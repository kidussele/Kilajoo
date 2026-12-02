export function inferSession(isoTimestamp) {
  const d = new Date(isoTimestamp);
  const hour = Number.isNaN(d.getTime()) ? 8 : d.getUTCHours();
  if (hour >= 7 && hour < 13) return 'London';
  if (hour >= 13 && hour < 21) return 'New York';
  return 'Tokyo';
}

export function calculatePips(symbol, direction, entryPrice, exitPrice) {
  if (!Number.isFinite(entryPrice) || !Number.isFinite(exitPrice) || exitPrice === 0) return 0;
  const upper = String(symbol || '').toUpperCase();
  const multiplier = upper.includes('JPY') ? 100 : upper.includes('XAU') || upper.includes('GOLD') ? 10 : 10000;
  const diff = direction === 'SHORT' ? entryPrice - exitPrice : exitPrice - entryPrice;
  return Number((diff * multiplier).toFixed(1));
}

export function calculateRMultiple(direction, entryPrice, exitPrice, stopLoss) {
  if (!Number.isFinite(stopLoss) || !stopLoss || !Number.isFinite(exitPrice)) return 0;
  const riskDist = Math.abs(entryPrice - stopLoss);
  if (riskDist <= 0) return 0;
  const rewardDist = direction === 'SHORT' ? entryPrice - exitPrice : exitPrice - entryPrice;
  return Number((rewardDist / riskDist).toFixed(2));
}

/**
 * Processes an MT5 deal/position/order payload idempotently inside a transaction.
 * Rejects cancelled/rejected orders from being recorded as executed trades.
 * Aggregates multiple deals (partial closes, commissions, swaps) into a single position trade.
 */
export function processMt5Event(db, account, payload) {
  const now = new Date().toISOString();
  let dealsProcessed = 0;

  db.exec('BEGIN IMMEDIATE;');
  try {
    // Update account telemetry if supplied
    if (
      Number.isFinite(Number(payload.balance)) ||
      Number.isFinite(Number(payload.equity))
    ) {
      const bal = Number.isFinite(Number(payload.balance))
        ? Number(payload.balance)
        : account.current_balance;
      const eq = Number.isFinite(Number(payload.equity))
        ? Number(payload.equity)
        : account.current_equity;
      const cur = payload.currency || account.currency;
      const lev = Number.isFinite(Number(payload.leverage))
        ? Number(payload.leverage)
        : account.leverage;
      db.prepare(
        `UPDATE trading_accounts
         SET current_balance = ?, current_equity = ?, currency = ?, leverage = ?,
             status = 'connected', last_sync_at = ?, last_error = NULL
         WHERE id = ?`
      ).run(bal, eq, cur, lev, now, account.id);
    }

    // Record orders (including pending & cancelled, but never create trades for rejected/cancelled orders)
    const orders = Array.isArray(payload.orders) ? payload.orders : [];
    for (const ord of orders) {
      if (!ord?.ticket) continue;
      db.prepare(
        `INSERT INTO orders (account_id, ticket, symbol, order_type, state, volume, price_open, sl, tp, placed_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(account_id, ticket) DO UPDATE SET
           state = excluded.state,
           volume = excluded.volume,
           price_open = excluded.price_open,
           sl = excluded.sl,
           tp = excluded.tp,
           updated_at = excluded.updated_at`
      ).run(
        account.id,
        String(ord.ticket),
        String(ord.symbol || ''),
        String(ord.orderType || 'MARKET'),
        String(ord.state || 'PLACED'),
        Number(ord.volume || 0),
        Number(ord.priceOpen || 0),
        ord.sl != null ? Number(ord.sl) : null,
        ord.tp != null ? Number(ord.tp) : null,
        ord.placedAt || now,
        now
      );
    }

    // Record position SL/TP modifications or open positions
    const positions = Array.isArray(payload.positions) ? payload.positions : [];
    for (const pos of positions) {
      if (!pos?.positionId) continue;
      const dir = String(pos.direction || 'LONG').toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG';
      db.prepare(
        `INSERT INTO positions (account_id, position_id, symbol, direction, volume_open, open_price, sl, tp, status, opened_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(account_id, position_id) DO UPDATE SET
           sl = excluded.sl,
           tp = excluded.tp,
           volume_open = excluded.volume_open,
           status = excluded.status`
      ).run(
        account.id,
        String(pos.positionId),
        String(pos.symbol || ''),
        dir,
        Number(pos.volume || 0),
        Number(pos.openPrice || 0),
        pos.sl != null ? Number(pos.sl) : null,
        pos.tp != null ? Number(pos.tp) : null,
        String(pos.status || 'open'),
        pos.openedAt || now
      );

      // Update or create open trade record for open position
      const posId = String(pos.positionId);
      const existingTrade = db
        .prepare('SELECT * FROM trades WHERE account_id = ? AND external_position_id = ?')
        .get(account.id, posId);

      if (!existingTrade) {
        db.prepare(
          `INSERT INTO trades (
            id, user_id, account_id, source, external_position_id, symbol, direction, session,
            timeframe, volume, entry_price, stop_loss, take_profit, status, opened_at, created_at, updated_at
          ) VALUES (?, ?, ?, 'mt5', ?, ?, ?, ?, 'M15', ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `trd_mt5_${account.id}_${posId}`,
          account.user_id,
          account.id,
          posId,
          String(pos.symbol || ''),
          dir,
          inferSession(pos.openedAt || now),
          Number(pos.volume || 0),
          Number(pos.openPrice || 0),
          pos.sl != null ? Number(pos.sl) : null,
          pos.tp != null ? Number(pos.tp) : null,
          String(pos.status || 'open'),
          pos.openedAt || now,
          now,
          now
        );
      } else {
        db.prepare(
          `UPDATE trades SET stop_loss = ?, take_profit = ?, updated_at = ? WHERE id = ?`
        ).run(
          pos.sl != null ? Number(pos.sl) : existingTrade.stop_loss,
          pos.tp != null ? Number(pos.tp) : existingTrade.take_profit,
          now,
          existingTrade.id
        );
      }
    }

    // Process executed deals idempotently
    const deals = Array.isArray(payload.deals) ? payload.deals : [];
    const touchedPositions = new Set();

    for (const deal of deals) {
      if (!deal?.dealTicket || !deal?.positionId) continue;
      // Skip non-trade balance/credit/rejected operations
      const entryType = String(deal.entryType || '').toUpperCase();
      if (!['IN', 'OUT', 'INOUT'].includes(entryType)) continue;

      const dealTicket = String(deal.dealTicket);
      const positionId = String(deal.positionId);
      const direction = String(deal.direction || 'LONG').toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG';

      const existingDeal = db
        .prepare('SELECT id FROM deals WHERE account_id = ? AND deal_ticket = ?')
        .get(account.id, dealTicket);

      if (existingDeal) continue; // Idempotent duplicate prevention

      db.prepare(
        `INSERT INTO deals (
          account_id, deal_ticket, position_id, order_ticket, symbol, direction, entry_type,
          volume, price, commission, swap, profit, executed_at, raw_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        account.id,
        dealTicket,
        positionId,
        deal.orderTicket ? String(deal.orderTicket) : null,
        String(deal.symbol || ''),
        direction,
        entryType,
        Number(deal.volume || 0),
        Number(deal.price || 0),
        Number(deal.commission || 0),
        Number(deal.swap || 0),
        Number(deal.profit || 0),
        deal.executedAt || now,
        JSON.stringify(deal)
      );

      dealsProcessed += 1;
      touchedPositions.add(positionId);
    }

    // Re-aggregate every touched position from all its recorded deals
    for (const posId of touchedPositions) {
      const posDeals = db
        .prepare('SELECT * FROM deals WHERE account_id = ? AND position_id = ? ORDER BY executed_at ASC, id ASC')
        .all(account.id, posId);

      if (posDeals.length === 0) continue;

      const inDeals = posDeals.filter((d) => d.entry_type === 'IN' || d.entry_type === 'INOUT');
      const outDeals = posDeals.filter((d) => d.entry_type === 'OUT' || d.entry_type === 'INOUT');

      const totalInVol = inDeals.reduce((s, d) => s + Number(d.volume), 0);
      const totalOutVol = outDeals.reduce((s, d) => s + Number(d.volume), 0);

      const weightedEntry =
        totalInVol > 0
          ? inDeals.reduce((s, d) => s + Number(d.price) * Number(d.volume), 0) / totalInVol
          : Number(posDeals[0].price);

      const weightedExit =
        totalOutVol > 0
          ? outDeals.reduce((s, d) => s + Number(d.price) * Number(d.volume), 0) / totalOutVol
          : null;

      const commission = Number(posDeals.reduce((s, d) => s + Number(d.commission), 0).toFixed(2));
      const swap = Number(posDeals.reduce((s, d) => s + Number(d.swap), 0).toFixed(2));
      const grossPnl = Number(posDeals.reduce((s, d) => s + Number(d.profit), 0).toFixed(2));
      const netPnl = Number((grossPnl + commission + swap).toFixed(2));

      const firstDeal = posDeals[0];
      const lastDeal = posDeals[posDeals.length - 1];
      const isClosed = totalInVol > 0 && totalOutVol >= totalInVol - 1e-6;
      const isPartial = totalOutVol > 0 && !isClosed;
      const status = isClosed ? 'closed' : isPartial ? 'partial' : 'open';

      const openedAt = firstDeal.executed_at;
      const closedAt = isClosed ? lastDeal.executed_at : null;
      const holdingMinutes =
        closedAt && openedAt
          ? Math.max(0, Math.round((new Date(closedAt).getTime() - new Date(openedAt).getTime()) / 60000))
          : 0;

      const existingPos = db
        .prepare('SELECT sl, tp FROM positions WHERE account_id = ? AND position_id = ?')
        .get(account.id, posId);

      const sl = existingPos?.sl ?? null;
      const tp = existingPos?.tp ?? null;
      const pips = weightedExit ? calculatePips(firstDeal.symbol, firstDeal.direction, weightedEntry, weightedExit) : 0;
      const rMultiple = weightedExit && sl ? calculateRMultiple(firstDeal.direction, weightedEntry, weightedExit, sl) : 0;

      const tradeId = `trd_mt5_${account.id}_${posId}`;
      const existingTrade = db.prepare('SELECT id FROM trades WHERE id = ?').get(tradeId);

      if (!existingTrade) {
        db.prepare(
          `INSERT INTO trades (
            id, user_id, account_id, source, external_position_id, symbol, direction, session,
            timeframe, volume, entry_price, exit_price, stop_loss, take_profit,
            commission, swap, gross_pnl, net_pnl, r_multiple, pips, status,
            opened_at, closed_at, holding_minutes, created_at, updated_at
          ) VALUES (?, ?, ?, 'mt5', ?, ?, ?, ?, 'M15', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          tradeId,
          account.user_id,
          account.id,
          posId,
          firstDeal.symbol,
          firstDeal.direction,
          inferSession(openedAt),
          Number(totalInVol.toFixed(2)),
          Number(weightedEntry.toFixed(5)),
          weightedExit != null ? Number(weightedExit.toFixed(5)) : null,
          sl,
          tp,
          commission,
          swap,
          grossPnl,
          netPnl,
          rMultiple,
          pips,
          status,
          openedAt,
          closedAt,
          holdingMinutes,
          now,
          now
        );
      } else {
        db.prepare(
          `UPDATE trades SET
            volume = ?, entry_price = ?, exit_price = ?, commission = ?, swap = ?,
            gross_pnl = ?, net_pnl = ?, r_multiple = ?, pips = ?, status = ?,
            closed_at = ?, holding_minutes = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          Number(totalInVol.toFixed(2)),
          Number(weightedEntry.toFixed(5)),
          weightedExit != null ? Number(weightedExit.toFixed(5)) : null,
          commission,
          swap,
          grossPnl,
          netPnl,
          rMultiple,
          pips,
          status,
          closedAt,
          holdingMinutes,
          now,
          tradeId
        );
      }

      // Sync trade_executions rows
      const insertExec = db.prepare(
        `INSERT OR IGNORE INTO trade_executions (trade_id, deal_ticket, execution_type, volume, price, commission, swap, profit, executed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const d of posDeals) {
        insertExec.run(
          tradeId,
          d.deal_ticket,
          d.entry_type,
          d.volume,
          d.price,
          d.commission,
          d.swap,
          d.profit,
          d.executed_at
        );
      }

      // Upsert position summary
      db.prepare(
        `INSERT INTO positions (account_id, position_id, symbol, direction, volume_open, volume_closed, open_price, close_price, sl, tp, status, opened_at, closed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(account_id, position_id) DO UPDATE SET
           volume_open = excluded.volume_open,
           volume_closed = excluded.volume_closed,
           close_price = excluded.close_price,
           status = excluded.status,
           closed_at = excluded.closed_at`
      ).run(
        account.id,
        posId,
        firstDeal.symbol,
        firstDeal.direction,
        totalInVol,
        totalOutVol,
        weightedEntry,
        weightedExit,
        sl,
        tp,
        status,
        openedAt,
        closedAt
      );
    }

    db.prepare(
      'INSERT INTO mt5_sync_logs (account_id, event_type, status, message, deals_processed, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      account.id,
      payload.eventType || 'sync',
      'success',
      `Processed ${dealsProcessed} new deal(s), ${positions.length} position update(s), ${orders.length} order(s).`,
      dealsProcessed,
      now
    );

    db.exec('COMMIT;');
    return { ok: true, dealsProcessed };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
