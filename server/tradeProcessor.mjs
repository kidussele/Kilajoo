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
  if (!Number.isFinite(stopLoss) || stopLoss <= 0 || !Number.isFinite(exitPrice)) return 0;
  // Stop loss must be on the risk side of entry (below entry for LONG, above entry for SHORT).
  // A trailed/breakeven SL past entry does not represent initial risk and must not inflate R.
  const riskDist = direction === 'SHORT' ? stopLoss - entryPrice : entryPrice - stopLoss;
  if (riskDist <= 0) return 0;
  const rewardDist = direction === 'SHORT' ? entryPrice - exitPrice : exitPrice - entryPrice;
  return Number((rewardDist / riskDist).toFixed(2));
}

/**
 * Processes an MT5 deal/position/order payload idempotently.
 * Rejects cancelled/rejected orders from being recorded as executed trades.
 * Aggregates multiple deals (partial closes, commissions, swaps) into a single position trade.
 */
export async function processMt5Event(db, account, payload) {
  const now = new Date().toISOString();
  let dealsProcessed = 0;

  if (Number.isFinite(Number(payload.balance)) || Number.isFinite(Number(payload.equity))) {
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
    await db.run(
      `UPDATE trading_accounts
       SET current_balance = ?, current_equity = ?, currency = ?, leverage = ?,
           status = 'connected', last_sync_at = ?, last_error = NULL
       WHERE id = ?`,
      [bal, eq, cur, lev, now, account.id]
    );
  }

  const orders = Array.isArray(payload.orders) ? payload.orders : [];
  for (const ord of orders) {
    if (!ord?.ticket) continue;
    await db.run(
      `INSERT INTO orders (account_id, ticket, symbol, order_type, state, volume, price_open, sl, tp, placed_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(account_id, ticket) DO UPDATE SET
         state = excluded.state,
         volume = excluded.volume,
         price_open = excluded.price_open,
         sl = excluded.sl,
         tp = excluded.tp,
         updated_at = excluded.updated_at`,
      [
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
        now,
      ]
    );
  }

  const positions = Array.isArray(payload.positions) ? payload.positions : [];
  for (const pos of positions) {
    if (!pos?.positionId) continue;
    const dir = String(pos.direction || 'LONG').toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG';
    const posSl = pos.sl != null && Number(pos.sl) > 0 ? Number(pos.sl) : null;
    const posTp = pos.tp != null && Number(pos.tp) > 0 ? Number(pos.tp) : null;
    await db.run(
      `INSERT INTO positions (account_id, position_id, symbol, direction, volume_open, open_price, sl, tp, status, opened_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(account_id, position_id) DO UPDATE SET
         sl = excluded.sl,
         tp = excluded.tp,
         volume_open = excluded.volume_open,
         status = excluded.status`,
      [
        account.id,
        String(pos.positionId),
        String(pos.symbol || ''),
        dir,
        Number(pos.volume || 0),
        Number(pos.openPrice || 0),
        posSl,
        posTp,
        String(pos.status || 'open'),
        pos.openedAt || now,
      ]
    );

    const posId = String(pos.positionId);
    const existingTrade = await db.get(
      'SELECT * FROM trades WHERE account_id = ? AND external_position_id = ?',
      [account.id, posId]
    );

    if (!existingTrade) {
      const plannedR =
        posSl != null && posTp != null
          ? calculateRMultiple(dir, Number(pos.openPrice || 0), posTp, posSl)
          : 0;
      await db.run(
        `INSERT INTO trades (
          id, user_id, account_id, source, external_position_id, symbol, direction, session,
          timeframe, volume, entry_price, stop_loss, take_profit, r_multiple, status, opened_at, created_at, updated_at
        ) VALUES (?, ?, ?, 'mt5', ?, ?, ?, ?, 'M15', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `trd_mt5_${account.id}_${posId}`,
          account.user_id,
          account.id,
          posId,
          String(pos.symbol || ''),
          dir,
          inferSession(pos.openedAt || now),
          Number(pos.volume || 0),
          Number(pos.openPrice || 0),
          posSl,
          posTp,
          plannedR,
          String(pos.status || 'open'),
          pos.openedAt || now,
          now,
          now,
        ]
      );
    } else {
      const nextSl = posSl != null ? posSl : existingTrade.stop_loss;
      const nextTp = posTp != null ? posTp : existingTrade.take_profit;
      const nextR =
        existingTrade.exit_price != null && nextSl != null
          ? calculateRMultiple(existingTrade.direction, existingTrade.entry_price, existingTrade.exit_price, nextSl)
          : nextSl != null && nextTp != null
          ? calculateRMultiple(existingTrade.direction, existingTrade.entry_price, nextTp, nextSl)
          : existingTrade.r_multiple;
      await db.run(
        'UPDATE trades SET stop_loss = ?, take_profit = ?, r_multiple = ?, updated_at = ? WHERE id = ?',
        [nextSl, nextTp, nextR, now, existingTrade.id]
      );
    }
  }

  const deals = Array.isArray(payload.deals) ? payload.deals : [];
  const touchedPositions = new Set();

  for (const deal of deals) {
    if (!deal?.dealTicket || !deal?.positionId || !deal?.symbol || Number(deal.volume) <= 0) continue;
    const entryType = String(deal.entryType || '').toUpperCase();
    if (!['IN', 'OUT', 'INOUT'].includes(entryType)) continue;

    const dealTicket = String(deal.dealTicket);
    const positionId = String(deal.positionId);
    const direction = String(deal.direction || 'LONG').toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG';

    const existingDeal = await db.get(
      'SELECT id FROM deals WHERE account_id = ? AND deal_ticket = ?',
      [account.id, dealTicket]
    );
    if (existingDeal) continue;

    await db.run(
      `INSERT INTO deals (
        account_id, deal_ticket, position_id, order_ticket, symbol, direction, entry_type,
        volume, price, commission, swap, profit, executed_at, raw_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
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
        JSON.stringify(deal),
      ]
    );

    dealsProcessed += 1;
    touchedPositions.add(positionId);
  }

  for (const posId of touchedPositions) {
    const posDeals = await db.all(
      'SELECT * FROM deals WHERE account_id = ? AND position_id = ? ORDER BY executed_at ASC, id ASC',
      [account.id, posId]
    );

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

    const existingPos = await db.get(
      'SELECT sl, tp FROM positions WHERE account_id = ? AND position_id = ?',
      [account.id, posId]
    );

    const tradeId = `trd_mt5_${account.id}_${posId}`;
    const existingTrade = await db.get(
      'SELECT id, stop_loss, take_profit FROM trades WHERE id = ?',
      [tradeId]
    );

    // Prefer the initial SL from the entry (IN) deal so trailing SL to breakeven does not overwrite initial risk
    let initialDealSl = null;
    let latestDealTp = null;
    for (const d of posDeals) {
      if (d.raw_json) {
        try {
          const parsed = JSON.parse(d.raw_json);
          const pSl = parsed.sl != null && Number(parsed.sl) > 0 ? Number(parsed.sl) : null;
          const pTp = parsed.tp != null && Number(parsed.tp) > 0 ? Number(parsed.tp) : null;
          if (pSl != null && initialDealSl == null) {
            const isRiskSide = firstDeal.direction === 'SHORT' ? pSl > weightedEntry : pSl < weightedEntry;
            if (d.entry_type === 'IN' || isRiskSide) {
              initialDealSl = pSl;
            }
          }
          if (pTp != null) latestDealTp = pTp;
        } catch {
          // ignore invalid raw_json
        }
      }
    }

    const existingSlValid =
      existingTrade?.stop_loss &&
      Number(existingTrade.stop_loss) > 0 &&
      (firstDeal.direction === 'SHORT'
        ? Number(existingTrade.stop_loss) > weightedEntry
        : Number(existingTrade.stop_loss) < weightedEntry);

    const sl =
      initialDealSl ??
      (existingSlValid ? Number(existingTrade.stop_loss) : null) ??
      (existingPos?.sl && Number(existingPos.sl) > 0 ? Number(existingPos.sl) : null);
    const tp = existingPos?.tp && Number(existingPos.tp) > 0
      ? Number(existingPos.tp)
      : latestDealTp ?? (existingTrade?.take_profit && Number(existingTrade.take_profit) > 0 ? Number(existingTrade.take_profit) : null);
    const pips = weightedExit ? calculatePips(firstDeal.symbol, firstDeal.direction, weightedEntry, weightedExit) : 0;
    const rMultiple =
      weightedExit && sl
        ? calculateRMultiple(firstDeal.direction, weightedEntry, weightedExit, sl)
        : !weightedExit && sl && tp
        ? calculateRMultiple(firstDeal.direction, weightedEntry, tp, sl)
        : 0;

    if (!existingTrade) {
      await db.run(
        `INSERT INTO trades (
          id, user_id, account_id, source, external_position_id, symbol, direction, session,
          timeframe, volume, entry_price, exit_price, stop_loss, take_profit,
          commission, swap, gross_pnl, net_pnl, r_multiple, pips, status,
          opened_at, closed_at, holding_minutes, created_at, updated_at
        ) VALUES (?, ?, ?, 'mt5', ?, ?, ?, ?, 'M15', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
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
          now,
        ]
      );
    } else {
      await db.run(
        `UPDATE trades SET
          volume = ?, entry_price = ?, exit_price = ?, stop_loss = ?, take_profit = ?,
          commission = ?, swap = ?, gross_pnl = ?, net_pnl = ?, r_multiple = ?, pips = ?, status = ?,
          closed_at = ?, holding_minutes = ?, updated_at = ?
         WHERE id = ?`,
        [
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
          closedAt,
          holdingMinutes,
          now,
          tradeId,
        ]
      );
    }

    for (const d of posDeals) {
      await db.run(
        `INSERT OR IGNORE INTO trade_executions (trade_id, deal_ticket, execution_type, volume, price, commission, swap, profit, executed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          tradeId,
          d.deal_ticket,
          d.entry_type,
          d.volume,
          d.price,
          d.commission,
          d.swap,
          d.profit,
          d.executed_at,
        ]
      );
    }

    await db.run(
      `INSERT INTO positions (account_id, position_id, symbol, direction, volume_open, volume_closed, open_price, close_price, sl, tp, status, opened_at, closed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(account_id, position_id) DO UPDATE SET
         volume_open = excluded.volume_open,
         volume_closed = excluded.volume_closed,
         close_price = excluded.close_price,
         status = excluded.status,
         closed_at = excluded.closed_at`,
      [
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
        closedAt,
      ]
    );
  }

  await db.run(
    'INSERT INTO mt5_sync_logs (account_id, event_type, status, message, deals_processed, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [
      account.id,
      payload.eventType || 'sync',
      'success',
      `Processed ${dealsProcessed} new deal(s), ${positions.length} position update(s), ${orders.length} order(s).`,
      dealsProcessed,
      now,
    ]
  );

  return { ok: true, dealsProcessed };
}
