//+------------------------------------------------------------------+
//|                                              KILAJO_Sync_EA.mq5  |
//|                        KILAJO Automatic Trade Journaling EA      |
//|                        Broker-Independent MQL5 Integration       |
//+------------------------------------------------------------------+
#property copyright "KILAJO Precision Ledger"
#property version   "1.00"
#property strict

input string InpApiBaseUrl     = "https://kilajo.vercel.app"; // HTTPS KILAJO URL
input string InpAccountNumber  = "";                         // Expected MT5 Account # (Safety Guard)
input string InpAccountId      = "";                         // KILAJO Account ID
input string InpApiToken       = "";                         // Per-Account API Token
input string InpSigningSecret  = "";                         // Per-Account HMAC Signing Secret
input int    InpHeartbeatSec   = 30;                         // Heartbeat & Reconciliation Interval (sec)
input int    InpHistoryDays    = 30;                         // Historical Reconciliation Lookback (days)
input bool   InpAutoScreenshot = true;                       // Auto-Capture MT5 Chart on Open & Close

ulong  g_lastSyncedDealTicket = 0;
datetime g_lastReconcileTime  = 0;
bool   g_mismatchLogged       = false;

bool IsMatchingAccount()
{
   string currentLogin = IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN));
   if(StringLen(InpAccountNumber) > 0 && currentLogin != InpAccountNumber)
   {
      if(!g_mismatchLogged)
      {
         string msg = "KILAJO Sync EA paused: MT5 is logged into #" + currentLogin +
                      " but this EA preset is for #" + InpAccountNumber + ". Load the #" + currentLogin + " .set file.";
         Print(msg);
         Comment(msg);
         g_mismatchLogged = true;
      }
      return false;
   }
   if(g_mismatchLogged)
   {
      Comment("");
      g_mismatchLogged = false;
   }
   return true;
}

//+------------------------------------------------------------------+
//| Expert initialization function                                   |
//+------------------------------------------------------------------+
int OnInit()
{
   if(StringLen(InpAccountId) == 0 || StringLen(InpApiToken) == 0 || StringLen(InpSigningSecret) == 0)
   {
      string msg = "KILAJO Sync EA: Please enter InpAccountId, InpApiToken, and InpSigningSecret in the Inputs tab.";
      Print(msg);
      Alert(msg);
      return(INIT_PARAMETERS_INCORRECT);
   }

   EventSetTimer(MathMax(10, InpHeartbeatSec));
   Print("KILAJO Sync EA initialized for Account #", AccountInfoInteger(ACCOUNT_LOGIN),
         " on ", AccountInfoString(ACCOUNT_SERVER));

   if(IsMatchingAccount())
   {
      // Initial historical reconciliation on startup
      ReconcileHistory();
      SendHeartbeat();
   }
   return(INIT_SUCCEEDED);
}

//+------------------------------------------------------------------+
//| Expert deinitialization function                                 |
//+------------------------------------------------------------------+
void OnDeinit(const int reason)
{
   EventKillTimer();
   Comment("");
   Print("KILAJO Sync EA stopped. Reason=", reason);
}

//+------------------------------------------------------------------+
//| Timer event: Heartbeat + Historical Reconciliation               |
//+------------------------------------------------------------------+
void OnTimer()
{
   if(!IsMatchingAccount()) return;
   SendHeartbeat();
   ReconcileHistory();
}

//+------------------------------------------------------------------+
//| TradeTransaction event: Real-time capture                        |
//+------------------------------------------------------------------+
void OnTradeTransaction(const MqlTradeTransaction &trans,
                        const MqlTradeRequest &request,
                        const MqlTradeResult &result)
{
   if(!IsMatchingAccount()) return;
   if(trans.type == TRADE_TRANSACTION_DEAL_ADD)
   {
      ulong dealTicket = trans.deal;
      if(dealTicket > 0 && HistoryDealSelect(dealTicket))
      {
         string payload = BuildSingleDealPayload(dealTicket);
         PostSignedJson("/api/mt5/sync-event", payload);
         if(dealTicket > g_lastSyncedDealTicket)
            g_lastSyncedDealTicket = dealTicket;

         if(InpAutoScreenshot)
         {
            long entryType = HistoryDealGetInteger(dealTicket, DEAL_ENTRY);
            long posId = HistoryDealGetInteger(dealTicket, DEAL_POSITION_ID);
            if(entryType == DEAL_ENTRY_IN && posId > 0)
               CaptureAndUploadScreenshot((ulong)posId, "before");
            else if((entryType == DEAL_ENTRY_OUT || entryType == DEAL_ENTRY_OUT_BY) && posId > 0)
               CaptureAndUploadScreenshot((ulong)posId, "after");
         }
      }
   }
   else if(trans.type == TRADE_TRANSACTION_POSITION)
   {
      // Captures SL/TP modifications on open positions
      string payload = BuildOpenPositionsPayload();
      PostSignedJson("/api/mt5/sync-event", payload);
   }
   else if(trans.type == TRADE_TRANSACTION_ORDER_ADD ||
           trans.type == TRADE_TRANSACTION_ORDER_UPDATE ||
           trans.type == TRADE_TRANSACTION_ORDER_DELETE)
   {
      // Captures pending order placement, modification, or cancellation
      string payload = BuildAccountTelemetryPrefix() + "}";
      PostSignedJson("/api/mt5/sync-event", payload);
   }
}

//+------------------------------------------------------------------+
//| Historical Reconciliation for missed events after disconnect     |
//+------------------------------------------------------------------+
void ReconcileHistory()
{
   datetime toTime   = TimeCurrent() + 86400;
   datetime fromTime = TimeCurrent() - (InpHistoryDays * 86400);
   string dealsJson = "";
   ulong maxTicket = g_lastSyncedDealTicket;
   int dealCount = 0;

   if(HistorySelect(fromTime, toTime))
   {
      int total = HistoryDealsTotal();
      for(int i = 0; i < total; i++)
      {
         ulong ticket = HistoryDealGetTicket(i);
         if(ticket == 0 || ticket <= g_lastSyncedDealTicket)
            continue;

         long entry = HistoryDealGetInteger(ticket, DEAL_ENTRY);
         long dtype = HistoryDealGetInteger(ticket, DEAL_TYPE);
         string sym = HistoryDealGetString(ticket, DEAL_SYMBOL);
         double vol = HistoryDealGetDouble(ticket, DEAL_VOLUME);
         if((entry != DEAL_ENTRY_IN && entry != DEAL_ENTRY_OUT && entry != DEAL_ENTRY_INOUT) ||
            (dtype != DEAL_TYPE_BUY && dtype != DEAL_TYPE_SELL) ||
            StringLen(sym) == 0 || vol <= 0)
            continue;

         if(dealCount > 0) dealsJson += ",";
         dealsJson += FormatDealJson(ticket);
         dealCount++;

         if(ticket > maxTicket)
            maxTicket = ticket;
      }
   }

   string posJson = BuildOpenPositionsList();
   if(dealCount > 0 || StringLen(posJson) > 0)
   {
      string payload = BuildAccountTelemetryPrefix() +
                       ",\"positions\":[" + posJson + "]" +
                       ",\"deals\":[" + dealsJson + "]}";
      if(PostSignedJson("/api/mt5/sync-history", payload))
      {
         g_lastSyncedDealTicket = maxTicket;
      }
   }
   g_lastReconcileTime = TimeCurrent();
}

//+------------------------------------------------------------------+
//| Heartbeat with Balance, Equity, Currency, Leverage, Broker       |
//+------------------------------------------------------------------+
void SendHeartbeat()
{
   string payload = BuildAccountTelemetryPrefix() + "}";
   PostSignedJson("/api/mt5/heartbeat", payload);
}

string BuildAccountTelemetryPrefix()
{
   return StringFormat(
      "{\"accountNumber\":\"%I64d\",\"balance\":%.2f,\"equity\":%.2f,\"currency\":\"%s\",\"leverage\":%d,\"broker\":\"%s\",\"server\":\"%s\"",
      AccountInfoInteger(ACCOUNT_LOGIN),
      AccountInfoDouble(ACCOUNT_BALANCE),
      AccountInfoDouble(ACCOUNT_EQUITY),
      AccountInfoString(ACCOUNT_CURRENCY),
      (int)AccountInfoInteger(ACCOUNT_LEVERAGE),
      AccountInfoString(ACCOUNT_COMPANY),
      AccountInfoString(ACCOUNT_SERVER)
   );
}

string BuildSingleDealPayload(ulong dealTicket)
{
   return BuildAccountTelemetryPrefix() +
          ",\"positions\":[" + BuildOpenPositionsList() + "]" +
          ",\"deals\":[" + FormatDealJson(dealTicket) + "]}";
}

void CaptureAndUploadScreenshot(ulong posId, string kind)
{
   string fileName = StringFormat("kilajo_shot_%I64u_%s.png", posId, kind);
   if(!ChartScreenShot(0, fileName, 1280, 720, ALIGN_RIGHT))
   {
      Print("KILAJO Sync EA: ChartScreenShot failed, err=", GetLastError());
      return;
   }

   int handle = FileOpen(fileName, FILE_READ | FILE_BIN);
   if(handle == INVALID_HANDLE)
   {
      Print("KILAJO Sync EA: Failed to open screenshot file ", fileName);
      return;
   }

   int fileSize = (int)FileSize(handle);
   if(fileSize <= 0 || fileSize > 2200000)
   {
      FileClose(handle);
      FileDelete(fileName);
      return;
   }

   uchar rawBytes[];
   ArrayResize(rawBytes, fileSize);
   uint readCount = FileReadArray(handle, rawBytes, 0, fileSize);
   FileClose(handle);
   FileDelete(fileName);
   if(readCount == 0) return;

   uchar b64Bytes[];
   uchar emptyKey[];
   if(CryptEncode(CRYPT_BASE64, rawBytes, emptyKey, b64Bytes) <= 0)
   {
      Print("KILAJO Sync EA: Base64 encode failed, err=", GetLastError());
      return;
   }
   string b64Str = CharArrayToString(b64Bytes, 0, WHOLE_ARRAY, CP_UTF8);
   StringReplace(b64Str, "\r", "");
   StringReplace(b64Str, "\n", "");

   string payload = StringFormat(
      "{\"positionId\":\"%I64u\",\"kind\":\"%s\",\"imageDataUrl\":\"data:image/png;base64,%s\"}",
      posId,
      kind,
      b64Str
   );
   PostSignedJson("/api/mt5/screenshot", payload);
}

string FormatIsoTime(datetime ts)
{
   string s = TimeToString(ts, TIME_DATE|TIME_SECONDS);
   StringReplace(s, ".", "-");
   StringReplace(s, " ", "T");
   return s + "Z";
}

string BuildOpenPositionsList()
{
   string posJson = "";
   int total = PositionsTotal();
   int count = 0;
   for(int i = 0; i < total; i++)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      string dir = (PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY) ? "LONG" : "SHORT";
      datetime openTs = (datetime)PositionGetInteger(POSITION_TIME);
      if(count > 0) posJson += ",";
      posJson += StringFormat(
         "{\"positionId\":\"%I64u\",\"symbol\":\"%s\",\"direction\":\"%s\",\"volume\":%.2f,\"openPrice\":%.5f,\"sl\":%.5f,\"tp\":%.5f,\"status\":\"open\",\"openedAt\":\"%s\"}",
         PositionGetInteger(POSITION_IDENTIFIER),
         PositionGetString(POSITION_SYMBOL),
         dir,
         PositionGetDouble(POSITION_VOLUME),
         PositionGetDouble(POSITION_PRICE_OPEN),
         PositionGetDouble(POSITION_SL),
         PositionGetDouble(POSITION_TP),
         FormatIsoTime(openTs)
      );
      count++;
   }
   return posJson;
}

string BuildOpenPositionsPayload()
{
   return BuildAccountTelemetryPrefix() + ",\"positions\":[" + BuildOpenPositionsList() + "]}";
}

string FormatDealJson(ulong ticket)
{
   long entry = HistoryDealGetInteger(ticket, DEAL_ENTRY);
   string entryStr = (entry == DEAL_ENTRY_IN) ? "IN" : (entry == DEAL_ENTRY_OUT) ? "OUT" : "INOUT";
   long dtype = HistoryDealGetInteger(ticket, DEAL_TYPE);
   string dirStr = (dtype == DEAL_TYPE_BUY) ? "LONG" : "SHORT";
   datetime execTs = (datetime)HistoryDealGetInteger(ticket, DEAL_TIME);
   ulong orderTicket = (ulong)HistoryDealGetInteger(ticket, DEAL_ORDER);

   double sl = HistoryDealGetDouble(ticket, DEAL_SL);
   double tp = HistoryDealGetDouble(ticket, DEAL_TP);
   if((sl <= 0 || tp <= 0) && orderTicket > 0 && HistoryOrderSelect(orderTicket))
   {
      if(sl <= 0) sl = HistoryOrderGetDouble(orderTicket, ORDER_SL);
      if(tp <= 0) tp = HistoryOrderGetDouble(orderTicket, ORDER_TP);
   }

   return StringFormat(
      "{\"dealTicket\":\"%I64u\",\"positionId\":\"%I64u\",\"orderTicket\":\"%I64u\",\"symbol\":\"%s\",\"direction\":\"%s\",\"entryType\":\"%s\",\"volume\":%.2f,\"price\":%.5f,\"sl\":%.5f,\"tp\":%.5f,\"commission\":%.2f,\"swap\":%.2f,\"profit\":%.2f,\"executedAt\":\"%s\"}",
      ticket,
      HistoryDealGetInteger(ticket, DEAL_POSITION_ID),
      orderTicket,
      HistoryDealGetString(ticket, DEAL_SYMBOL),
      dirStr,
      entryStr,
      HistoryDealGetDouble(ticket, DEAL_VOLUME),
      HistoryDealGetDouble(ticket, DEAL_PRICE),
      sl,
      tp,
      HistoryDealGetDouble(ticket, DEAL_COMMISSION),
      HistoryDealGetDouble(ticket, DEAL_SWAP),
      HistoryDealGetDouble(ticket, DEAL_PROFIT),
      FormatIsoTime(execTs)
   );
}

//+------------------------------------------------------------------+
//| HMAC-SHA256 Request Signing & WebRequest Transport               |
//+------------------------------------------------------------------+
string BytesToHex(const uchar &arr[])
{
   string out = "";
   int n = ArraySize(arr);
   for(int i = 0; i < n; i++)
      out += StringFormat("%02x", arr[i]);
   return out;
}

string ComputeHmacSha256(string secret, string message)
{
   uchar key[], msg[], ipad[64], opad[64], hash1[], hash2[];
   StringToCharArray(secret, key, 0, WHOLE_ARRAY, CP_UTF8);
   ArrayResize(key, ArraySize(key) - 1);
   StringToCharArray(message, msg, 0, WHOLE_ARRAY, CP_UTF8);
   ArrayResize(msg, ArraySize(msg) - 1);

   if(ArraySize(key) > 64)
   {
      uchar hashedKey[];
      CryptEncode(CRYPT_HASH_SHA256, key, hashedKey, hashedKey);
      ArrayCopy(key, hashedKey);
   }
   ArrayInitialize(ipad, 0x36);
   ArrayInitialize(opad, 0x5c);
   for(int i = 0; i < ArraySize(key); i++)
   {
      ipad[i] ^= key[i];
      opad[i] ^= key[i];
   }

   uchar inner[], outer[];
   ArrayResize(inner, 64 + ArraySize(msg));
   ArrayCopy(inner, ipad, 0, 0, 64);
   ArrayCopy(inner, msg, 64, 0, ArraySize(msg));
   CryptEncode(CRYPT_HASH_SHA256, inner, hash1, hash1);

   ArrayResize(outer, 64 + ArraySize(hash1));
   ArrayCopy(outer, opad, 0, 0, 64);
   ArrayCopy(outer, hash1, 64, 0, ArraySize(hash1));
   CryptEncode(CRYPT_HASH_SHA256, outer, hash2, hash2);

   return BytesToHex(hash2);
}

bool PostSignedJson(string endpoint, string jsonBody)
{
   string url = InpApiBaseUrl + endpoint;
   string ts  = IntegerToString((long)TimeGMT());
   string nonce = IntegerToString((long)GetTickCount64()) + "_" + IntegerToString(MathRand());
   string signature = ComputeHmacSha256(InpSigningSecret, ts + "." + nonce + "." + jsonBody);

   string headers =
      "Content-Type: application/json\r\n" +
      "X-Kilajo-Account: " + InpAccountId + "\r\n" +
      "X-Kilajo-Token: " + InpApiToken + "\r\n" +
      "X-Kilajo-Timestamp: " + ts + "\r\n" +
      "X-Kilajo-Nonce: " + nonce + "\r\n" +
      "X-Kilajo-Signature: " + signature + "\r\n";

   uchar post[], res[];
   string resHeaders;
   StringToCharArray(jsonBody, post, 0, WHOLE_ARRAY, CP_UTF8);
   ArrayResize(post, ArraySize(post) - 1);

   int status = WebRequest("POST", url, headers, 5000, post, res, resHeaders);
   if(status < 200 || status >= 300)
   {
      Print("KILAJO Sync EA error [", endpoint, "] HTTP=", status, " Err=", GetLastError());
      return false;
   }
   return true;
}
//+------------------------------------------------------------------+
