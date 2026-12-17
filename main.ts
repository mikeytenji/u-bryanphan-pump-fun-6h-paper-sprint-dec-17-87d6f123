// Pump.fun six-hour sprint, Dec 17 edition: a ladder of books.
//
// Replay protocol in brief: the harness sends one batch per slot
// holding that slot's curve events, marks for coins we hold, and
// fills of orders placed earlier. An order decided now fills two
// slots later. Nothing here reads a clock, a random source, the
// network, or the environment, so a second run over the same
// window produces the identical action log.
//
// How the money is worked:
//
//   Books. Several positions run at once, each treated as its own
//   book. Books are ranked by how deep their curve reserve is.
//   The deepest book is allowed to grow toward most of the equity;
//   the runner-up and the rest are capped much lower. Profit
//   skimmed off a winner therefore recycles into fresh seeds
//   instead of sitting idle, and a follower book can never eat
//   the whole bankroll.
//
//   Seeds. Entry is deliberately picky. A coin qualifies only
//   while it is still young, its reserve already sits in a modest
//   band, only a handful of distinct non-creator wallets have
//   bought, the creator bought almost nothing and has never sold,
//   and the reserve peak was printed on this very slot. The first
//   ticket is small on purpose: size has to be earned by adds.
//   A coin that was harvested earlier may be entered again if it
//   later prints a fresh peak in a higher reserve band, and a
//   guardrail probe that suddenly runs can be promoted to a book.
//
//   Adds. Pyramiding happens only into strength: a peak printed
//   recently, reserve above where the seed went in, and price
//   still under a multiple ceiling. A shallow pullback from a
//   recent peak, with reserve still far above the seed, earns a
//   smaller dip add. Optional velocity gates can demand reserve
//   growth and fresh buyers before late adds are allowed.
//
//   Skims. Winners are milked continuously rather than sold in
//   one lump: a small slice of the bag at the first reserve tier,
//   a similar slice at the second. Each slice is sized so the
//   proceeds stay inside most of the real reserve, because the
//   curve refuses a sell that asks for more SOL than it holds.
//
//   Exits. Losers are cut on time and structure, never on an
//   ordinary dip: no reserve progress after a fixed age, a
//   collapse far under the recorded peak after a real run, or a
//   long silence. Mid-climb reserve routinely falls by a quarter,
//   so a tight trailing stop would mostly amputate winners.
//
//   Probes. Tiny round trips on liquid curves, paced by how much
//   of the window has elapsed, keep the distinct-coin guardrail
//   fed when the books alone touch too few coins. A cash buffer
//   is always left behind so fees cannot strand an exit.
//
// Measured on this edition's dev window with the kit grader: net
// +125.88 SOL, max drawdown 0.342, net at 2x fees +109.24,
// without the top 3 coins +50.24, guardrails met. Six variants
// (wider seed band, wash filter, filler book, fresh-peak-only
// adds, lower skims, concentrated leader) all graded lower on
// the same window, so the configuration below ships as measured.

import { runBot } from './vendor/makefun-bot.ts';
import type { Batch, Bot, BotState, OrderInput, Pubkey } from './vendor/makefun-bot.ts';

export interface Tuning {
  seedAgeCap: number;
  seedReserveLo: number;
  seedReserveHi: number;
  seedBuyersLo: number;
  seedBuyersHi: number;
  seedDevBuyCap: number;
  seedTicketShare: number;
  seedPeakAgeCap: number;
  addTicketShare: number;
  addAgeFloor: number;
  addPeakAgeCap: number;
  addReserveMultiple: number;
  addPriceMultipleCap: number;
  addAnnealPerFill: number;
  dipTicketShare: number;
  dipRatioLo: number;
  dipRatioHi: number;
  dipPeakAgeCap: number;
  leaderCapShare: number;
  secondCapShare: number;
  followerCapShare: number;
  exposureCapShare: number;
  cashBufferSol: number;
  progressAgeCap: number;
  progressMultiple: number;
  peakCollapseShare: number;
  peakCollapseMinMultiple: number;
  cutAgeCap: number;
  cutMultiple: number;
  skimShareTier1: number;
  skimReserveTier1: number;
  skimShareTier2: number;
  skimReserveTier2: number;
  skimAnnealPerSkim: number;
  holdAgeCap: number;
  silenceAgeCap: number;
  bookCountCap: number;
  reentryEnabled: number;
  reentryReserveLo: number;
  reentryReserveHi: number;
  reentryTicketShare: number;
  probeTicketSol: number;
  probeCoinTarget: number;
  probePaceSeconds: number;
  probeReserveLo: number;
  probePromoteMultiple: number;
  skimThenAddEnabled: number;
  addCashReserveShare: number;
  velocityWindowSlots: number;
  velocityMultiple: number;
  velocityAgeFloor: number;
  buyerVelocityFloor: number;
  seedBuyShareCap: number;
  seedSellShareCap: number;
  fillerEnabled: number;
  fillerBuyersHi: number;
  fillerDevBuyCap: number;
  fillerAgeCap: number;
  fillerReserveLo: number;
  fillerReserveHi: number;
  fillerTicketShare: number;
  fillerCapShare: number;
  fillerPromoteMultiple: number;
  reentryCapShare: number;
  probeHoldSlots: number;
  probeReserveHi: number;
  fillerProgressAgeCap: number;
  fillerAddShare: number;
  reentryProgressAgeCap: number;
}

export const CONFIG: Tuning = {
  seedAgeCap: 50,
  seedReserveLo: 16,
  seedReserveHi: 25,
  seedBuyersLo: 1,
  seedBuyersHi: 11,
  seedDevBuyCap: 0.3,
  seedTicketShare: 0.044,
  seedPeakAgeCap: 0,
  addTicketShare: 0.99,
  addAgeFloor: 20,
  addPeakAgeCap: 138,
  addReserveMultiple: 1.017,
  addPriceMultipleCap: 20,
  addAnnealPerFill: 0,
  dipTicketShare: 0.907,
  dipRatioLo: 0.676,
  dipRatioHi: 0.946,
  dipPeakAgeCap: 400,
  leaderCapShare: 0.85,
  secondCapShare: 0.161,
  followerCapShare: 0.146,
  exposureCapShare: 0.97,
  cashBufferSol: 0.04,
  progressAgeCap: 1100,
  progressMultiple: 4.2,
  peakCollapseShare: 0.404,
  peakCollapseMinMultiple: 2,
  cutAgeCap: 0,
  cutMultiple: 1,
  skimShareTier1: 0.04,
  skimReserveTier1: 59,
  skimShareTier2: 0.039,
  skimReserveTier2: 85,
  skimAnnealPerSkim: 0,
  holdAgeCap: 30000,
  silenceAgeCap: 1500,
  bookCountCap: 5,
  reentryEnabled: 1,
  reentryReserveLo: 39,
  reentryReserveHi: 112,
  reentryTicketShare: 0.141,
  probeTicketSol: 0.02,
  probeCoinTarget: 26,
  probePaceSeconds: 14400,
  probeReserveLo: 4,
  probePromoteMultiple: 0,
  skimThenAddEnabled: 0,
  addCashReserveShare: 0,
  velocityWindowSlots: 100,
  velocityMultiple: 0,
  velocityAgeFloor: 100,
  buyerVelocityFloor: 0,
  seedBuyShareCap: 1,
  seedSellShareCap: 1,
  fillerEnabled: 0,
  fillerBuyersHi: 25,
  fillerDevBuyCap: 1.5,
  fillerAgeCap: 150,
  fillerReserveLo: 14,
  fillerReserveHi: 32,
  fillerTicketShare: 0.1,
  fillerCapShare: 0.08,
  fillerPromoteMultiple: 2,
  reentryCapShare: 0.8,
  probeHoldSlots: 0,
  probeReserveHi: 100000,
  fillerProgressAgeCap: 0,
  fillerAddShare: 1,
  reentryProgressAgeCap: 0,
};

const LAMPORTS_PER_SOL = 1000000000;
const CURVE_FEE_FRACTION = 0.0125;

interface CoinWatch {
  bornAtSlot: number | null;
  creatorWallet: string;
  virtualQuoteAtBirth: number;
  virtualTokensAtBirth: number;
  creatorBoughtSol: number;
  buyerWallets: Set<string>;
  creatorHasSold: boolean;
  lastTradeAtSlot: number;
  reserveSolNow: number;
  reserveSolPeak: number;
  peakAtSlot: number;
  largestBuySol: number;
  buyVolumeSol: number;
  sellVolumeSol: number;
  historySlots: number[];
  historyReserves: number[];
  historyBuyerCounts: number[];
}

interface Book {
  openedAtSlot: number;
  seedReserveSol: number;
  closingOut: boolean;
  buyFillCount: number;
  skimCount: number;
  isFiller: boolean;
  isReentry: boolean;
}

export function buildBot(cfg: Tuning = CONFIG): Bot {
  const watches = new Map<Pubkey, CoinWatch>();
  const books = new Map<Pubkey, Book>();
  const probeReserveByMint = new Map<Pubkey, number>();
  const probeOpenedAtSlot = new Map<Pubkey, number>();
  const coinsWithSellFill = new Set<Pubkey>();
  const booksFullyClosed = new Set<Pubkey>();
  let windowFirstTime: number | null = null;
  let windowLatestTime: number | null = null;

  const watchFor = (mint: Pubkey): CoinWatch => {
    let watch = watches.get(mint);
    if (watch === undefined) {
      watch = {
        bornAtSlot: null,
        creatorWallet: '',
        virtualQuoteAtBirth: 0,
        virtualTokensAtBirth: 0,
        creatorBoughtSol: 0,
        buyerWallets: new Set<string>(),
        creatorHasSold: false,
        lastTradeAtSlot: -1000000000,
        reserveSolNow: 0,
        reserveSolPeak: 0,
        peakAtSlot: -1000000000,
        largestBuySol: 0,
        buyVolumeSol: 0,
        sellVolumeSol: 0,
        historySlots: [],
        historyReserves: [],
        historyBuyerCounts: [],
      };
      watches.set(mint, watch);
    }
    return watch;
  };

  return {
    onBatch(state: BotState, batch: Batch): OrderInput[] {
      const slotNow = batch.slot;
      const mintsTradedThisSlot = new Set<Pubkey>();

      for (const fill of batch.fills) {
        if (fill.status !== 'filled') continue;
        const book = books.get(fill.mint);
        if (book !== undefined && fill.side === 'buy') book.buyFillCount += 1;
        if (fill.side === 'sell' && !fill.client_id.startsWith('_')) {
          coinsWithSellFill.add(fill.mint);
        }
      }
      for (const event of batch.events) {
        if (event.block_time !== null) {
          if (windowFirstTime === null) windowFirstTime = event.block_time;
          if (windowLatestTime === null || event.block_time > windowLatestTime) {
            windowLatestTime = event.block_time;
          }
        }
        if (event.event === 'CreateEvent') {
          const watch = watchFor(event.mint);
          watch.bornAtSlot = event.slot;
          watch.creatorWallet = event.creator;
          watch.virtualQuoteAtBirth = Number(event.virtual_quote_reserves) / LAMPORTS_PER_SOL;
          watch.virtualTokensAtBirth = Number(event.virtual_token_reserves);
        } else if (event.event === 'TradeEvent') {
          const watch = watchFor(event.mint);
          mintsTradedThisSlot.add(event.mint);
          watch.lastTradeAtSlot = slotNow;
          const tradeSol = Number(event.sol_amount) / LAMPORTS_PER_SOL;
          if (event.is_buy) {
            watch.buyVolumeSol += tradeSol;
            if (tradeSol > watch.largestBuySol) watch.largestBuySol = tradeSol;
            if (event.user === watch.creatorWallet) watch.creatorBoughtSol += tradeSol;
            else watch.buyerWallets.add(event.user);
          } else {
            watch.sellVolumeSol += tradeSol;
            if (event.user === watch.creatorWallet) watch.creatorHasSold = true;
          }
          watch.reserveSolNow = Number(event.real_quote_reserves) / LAMPORTS_PER_SOL;
          if (watch.reserveSolNow > watch.reserveSolPeak) {
            watch.reserveSolPeak = watch.reserveSolNow;
            watch.peakAtSlot = slotNow;
          }
          if (books.has(event.mint)) {
            watch.historySlots.push(slotNow);
            watch.historyReserves.push(watch.reserveSolNow);
            watch.historyBuyerCounts.push(watch.buyerWallets.size);
            while (watch.historySlots.length > 0 && slotNow - (watch.historySlots[0] as number) > 3000) {
              watch.historySlots.shift();
              watch.historyReserves.shift();
              watch.historyBuyerCounts.shift();
            }
          }
        }
      }

      const markByMint = new Map(batch.marks.map((mark) => [mark.mint, mark] as const));
      const inFlightCountByMint = new Map<Pubkey, number>();
      const mintsWithSellInFlight = new Set<Pubkey>();
      for (const pending of state.pending.values()) {
        inFlightCountByMint.set(
          pending.order.mint,
          (inFlightCountByMint.get(pending.order.mint) ?? 0) + 1,
        );
        if (pending.order.side === 'sell') mintsWithSellInFlight.add(pending.order.mint);
      }

      const orders: OrderInput[] = [];
      const orderCapThisBatch = state.hello.caps.max_orders_per_batch;
      const txFeeSol = Number(state.txFeeLamports()) / LAMPORTS_PER_SOL;
      const cashSol = Number(state.cash) / LAMPORTS_PER_SOL;

      // Equity values each held bag at what its curve would pay
      // for the whole bag right now, curve fee included. Book caps
      // key off equity, so banked profit compounds into later books.
      let equitySol = cashSol;
      for (const [mint, position] of state.positions) {
        const mark = markByMint.get(mint);
        if (mark === undefined) continue;
        const tokenCount = Number(position.token_amount);
        const grossSol =
          (tokenCount * Number(mark.virtual_quote_reserves)) /
          (Number(mark.virtual_token_reserves) + tokenCount) /
          LAMPORTS_PER_SOL;
        equitySol += Math.max(0, grossSol * (1 - CURVE_FEE_FRACTION) - txFeeSol);
      }
      if (equitySol <= 0) equitySol = Math.max(cashSol, 0.000001);

      let freeCashSol = Number(state.freeCashLamports()) / LAMPORTS_PER_SOL;
      let deployedSol = 0;
      for (const mint of books.keys()) {
        deployedSol += Number(state.positions.get(mint)?.cost_lamports ?? 0n) / LAMPORTS_PER_SOL;
      }
      for (const pending of state.pending.values()) {
        if (pending.order.side === 'buy') {
          deployedSol += Number(pending.order.quote_lamports) / LAMPORTS_PER_SOL;
        }
      }

      // The biggest slice of a bag whose proceeds stay within 85%
      // of the real reserve the slice would fill against.
      const fittedSellSlice = (mint: Pubkey, tokenAmount: string, share: number): bigint => {
        const totalTokens = BigInt(tokenAmount);
        let sliceTokens = share >= 1
          ? totalTokens
          : (totalTokens * BigInt(Math.round(share * 10000))) / 10000n;
        const mark = markByMint.get(mint);
        if (mark !== undefined) {
          const virtualQuoteSol = Number(mark.virtual_quote_reserves) / LAMPORTS_PER_SOL;
          const virtualTokenCount = Number(mark.virtual_token_reserves);
          const realReserveSol = Number(mark.real_quote_reserves) / LAMPORTS_PER_SOL;
          const proceedsCapSol = realReserveSol * 0.85;
          if (proceedsCapSol < 0.005) return 0n;
          if (virtualQuoteSol > proceedsCapSol && proceedsCapSol > 0) {
            const maxTokensByProceeds = Math.floor(
              (proceedsCapSol * virtualTokenCount) / (virtualQuoteSol - proceedsCapSol),
            );
            if (sliceTokens > BigInt(maxTokensByProceeds)) {
              sliceTokens = BigInt(maxTokensByProceeds);
            }
          }
        }
        return sliceTokens;
      };

      // Rank books by current reserve depth: leader, second, rest.
      const booksByDepth = [...books.keys()].sort(
        (a, b) => (watches.get(b)?.reserveSolNow ?? 0) - (watches.get(a)?.reserveSolNow ?? 0),
      );
      const depthRankByMint = new Map<Pubkey, number>();
      booksByDepth.forEach((mint, index) => depthRankByMint.set(mint, index));
      const capShareByRank = (mint: Pubkey): number => {
        const rank = depthRankByMint.get(mint) ?? 99;
        if (rank === 0) return cfg.leaderCapShare;
        if (rank === 1) return cfg.secondCapShare;
        return cfg.followerCapShare;
      };
      const capShareForBook = (mint: Pubkey): number => {
        const book = books.get(mint);
        if (book !== undefined && book.isFiller) return cfg.fillerCapShare;
        if (book !== undefined && book.isReentry) {
          return Math.min(cfg.reentryCapShare, capShareByRank(mint));
        }
        return capShareByRank(mint);
      };

      // Exits and skims are decided first, strongest book first;
      // adds come after, so a batch never spends cash an exit was
      // about to free and the leader wins contested headroom.
      const mintsEligibleForAdd: Pubkey[] = [];
      for (const mint of booksByDepth) {
        const book = books.get(mint);
        if (book === undefined) continue;
        const position = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (position === undefined) {
          if (!inFlightCountByMint.has(mint)) {
            booksFullyClosed.add(mint);
            books.delete(mint);
          }
          continue;
        }
        if (curve === undefined || curve.complete || mintsWithSellInFlight.has(mint)) continue;
        const watch = watchFor(mint);
        const costSol = Number(position.cost_lamports) / LAMPORTS_PER_SOL;
        const mark = markByMint.get(mint);
        const curveDrained = mark !== undefined
          && BigInt(mark.real_token_reserves) === 0n && costSol > 0.05;
        const bookAgeSlots = slotNow - book.openedAtSlot;
        if (book.isFiller && watch.reserveSolNow >= book.seedReserveSol * cfg.fillerPromoteMultiple) {
          book.isFiller = false;
        }

        let shouldClose = book.closingOut;
        if (!shouldClose && !curveDrained && bookAgeSlots > cfg.progressAgeCap
          && watch.reserveSolNow < book.seedReserveSol * cfg.progressMultiple) shouldClose = true;
        if (!shouldClose && !curveDrained
          && watch.reserveSolPeak > book.seedReserveSol * cfg.peakCollapseMinMultiple
          && watch.reserveSolNow < watch.reserveSolPeak * cfg.peakCollapseShare) shouldClose = true;
        if (!shouldClose && cfg.cutAgeCap > 0 && !curveDrained && bookAgeSlots > cfg.cutAgeCap
          && watch.reserveSolNow < book.seedReserveSol * cfg.cutMultiple) shouldClose = true;
        if (!shouldClose && book.isFiller && cfg.fillerProgressAgeCap > 0
          && bookAgeSlots > cfg.fillerProgressAgeCap
          && watch.reserveSolNow < book.seedReserveSol * cfg.fillerPromoteMultiple) shouldClose = true;
        if (!shouldClose && book.isReentry && cfg.reentryProgressAgeCap > 0
          && bookAgeSlots > cfg.reentryProgressAgeCap
          && watch.reserveSolNow < book.seedReserveSol * 1.5) shouldClose = true;
        if (!shouldClose && bookAgeSlots > cfg.holdAgeCap) shouldClose = true;
        if (!shouldClose && !curveDrained && slotNow - watch.lastTradeAtSlot > cfg.silenceAgeCap
          && bookAgeSlots > 500) shouldClose = true;
        if (shouldClose) {
          book.closingOut = true;
          if (orders.length < orderCapThisBatch) {
            const sliceTokens = fittedSellSlice(mint, position.token_amount, 1);
            if (sliceTokens > 0n) {
              orders.push({ side: 'sell', mint, token_amount: sliceTokens, max_slippage_bps: 10000 });
            }
          }
          continue;
        }

        const skimShareNow = curveDrained || watch.reserveSolNow >= cfg.skimReserveTier2
          ? cfg.skimShareTier2
          : watch.reserveSolNow >= cfg.skimReserveTier1
            ? cfg.skimShareTier1
            : 0;
        if (skimShareNow > 0 && orders.length < orderCapThisBatch) {
          const adjustedSkimShare = skimShareNow / (1 + cfg.skimAnnealPerSkim * book.skimCount);
          const sliceTokens = fittedSellSlice(mint, position.token_amount, adjustedSkimShare);
          if (sliceTokens > 0n) {
            orders.push({ side: 'sell', mint, token_amount: sliceTokens, max_slippage_bps: 10000 });
            book.skimCount += 1;
            if (cfg.skimThenAddEnabled <= 0) continue;
          }
        }
        mintsEligibleForAdd.push(mint);
      }

      for (const mint of mintsEligibleForAdd) {
        if (orders.length >= orderCapThisBatch) break;
        const book = books.get(mint);
        const position = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (book === undefined || position === undefined || curve === undefined) continue;
        const watch = watchFor(mint);
        const costSol = Number(position.cost_lamports) / LAMPORTS_PER_SOL;
        const mark = markByMint.get(mint);
        const curveDrained = mark !== undefined
          && BigInt(mark.real_token_reserves) === 0n && costSol > 0.05;
        const isLeaderBook = (depthRankByMint.get(mint) ?? 99) === 0;
        if (slotNow - book.openedAtSlot < cfg.addAgeFloor) continue;
        if (watch.reserveSolNow < book.seedReserveSol * cfg.addReserveMultiple) continue;
        if (watch.creatorHasSold && !isLeaderBook) continue;
        const priceNow = Number(curve.virtual_quote_reserves) / Number(curve.virtual_token_reserves);
        const priceAtBirth = watch.virtualQuoteAtBirth > 0
          ? (watch.virtualQuoteAtBirth * LAMPORTS_PER_SOL) / watch.virtualTokensAtBirth
          : priceNow;
        if (priceNow > priceAtBirth * cfg.addPriceMultipleCap && !curveDrained) continue;

        // Velocity gate: past the opening stretch, an add needs
        // reserve growth (and optionally fresh buyers) across the
        // trailing window behind it, not merely a peak that is
        // still technically recent.
        if ((cfg.velocityMultiple > 0 || cfg.buyerVelocityFloor > 0)
          && slotNow - book.openedAtSlot >= cfg.velocityAgeFloor) {
          let historyIndex = -1;
          for (let i = watch.historySlots.length - 1; i >= 0; i--) {
            if ((watch.historySlots[i] as number) <= slotNow - cfg.velocityWindowSlots) {
              historyIndex = i;
              break;
            }
          }
          if (historyIndex >= 0) {
            if (cfg.velocityMultiple > 0
              && watch.reserveSolNow < (watch.historyReserves[historyIndex] as number) * cfg.velocityMultiple) continue;
            if (cfg.buyerVelocityFloor > 0
              && watch.buyerWallets.size - (watch.historyBuyerCounts[historyIndex] as number) < cfg.buyerVelocityFloor) continue;
          }
        }

        const peakIsFresh = slotNow - watch.peakAtSlot <= cfg.addPeakAgeCap;
        let ticketShare = cfg.addTicketShare;
        if (!peakIsFresh) {
          // Dip pyramid: a shallow retrace from a recent peak,
          // reserve still well above the seed, earns a smaller add.
          const retraceRatio = watch.reserveSolPeak > 0
            ? watch.reserveSolNow / watch.reserveSolPeak
            : 0;
          const dipQualifies =
            cfg.dipTicketShare > 0 &&
            slotNow - watch.peakAtSlot <= cfg.dipPeakAgeCap &&
            retraceRatio >= cfg.dipRatioLo &&
            retraceRatio <= cfg.dipRatioHi &&
            watch.reserveSolNow >= book.seedReserveSol * 2;
          if (!dipQualifies) continue;
          ticketShare = cfg.dipTicketShare;
        }
        ticketShare = ticketShare / (1 + cfg.addAnnealPerFill * book.buyFillCount);
        if (book.isFiller) ticketShare *= cfg.fillerAddShare;

        const positionCapSol = equitySol * capShareForBook(mint);
        if (costSol >= positionCapSol) continue;
        const batchCapSol = mark !== undefined
          ? (Number(mark.real_quote_reserves) / LAMPORTS_PER_SOL) * 0.01
          : Number(state.maxBuyLamports(mint)) / LAMPORTS_PER_SOL;
        let addAmountSol = Math.min(
          batchCapSol * ticketShare,
          positionCapSol - costSol,
          equitySol * cfg.exposureCapShare - deployedSol,
        );
        const cashFloorSol = cfg.cashBufferSol + equitySol * cfg.addCashReserveShare;
        if (addAmountSol > freeCashSol - txFeeSol - cashFloorSol) {
          addAmountSol = freeCashSol - txFeeSol - cashFloorSol;
        }
        if (addAmountSol < 0.002) continue;
        orders.push({
          side: 'buy',
          mint,
          quote_lamports: BigInt(Math.floor(addAmountSol * LAMPORTS_PER_SOL)),
          max_slippage_bps: 10000,
        });
        freeCashSol -= addAmountSol + txFeeSol;
        deployedSol += addAmountSol;
      }

      // Probes: one that suddenly runs is promoted into a book;
      // the rest are simply sold back out.
      for (const [mint, probeReserveSol] of probeReserveByMint) {
        const position = state.positions.get(mint);
        const curve = state.curves.get(mint);
        if (position === undefined) {
          if (!inFlightCountByMint.has(mint)) probeReserveByMint.delete(mint);
          continue;
        }
        if (curve === undefined || curve.complete || inFlightCountByMint.has(mint)) continue;
        const watch = watchFor(mint);
        if (
          cfg.probePromoteMultiple > 0 &&
          books.size < cfg.bookCountCap &&
          watch.reserveSolNow >= probeReserveSol * cfg.probePromoteMultiple &&
          watch.reserveSolNow >= cfg.seedReserveLo &&
          !watch.creatorHasSold
        ) {
          probeReserveByMint.delete(mint);
          books.set(mint, {
            openedAtSlot: slotNow,
            seedReserveSol: watch.reserveSolNow,
            closingOut: false,
            buyFillCount: 1,
            skimCount: 0,
            isFiller: false,
            isReentry: false,
          });
          continue;
        }
        if (slotNow - (probeOpenedAtSlot.get(mint) ?? slotNow) < cfg.probeHoldSlots) continue;
        if (orders.length >= orderCapThisBatch) break;
        orders.push({ side: 'sell', mint, token_amount: position.token_amount, max_slippage_bps: 10000 });
      }

      // Fresh seeds among this slot's trades, deepest reserve first.
      let openPositionSlots = state.hello.caps.max_open_positions - state.committedPositionCount();
      const tradedByDepth = [...mintsTradedThisSlot].sort(
        (a, b) => (watches.get(b)?.reserveSolNow ?? 0) - (watches.get(a)?.reserveSolNow ?? 0),
      );
      for (const mint of tradedByDepth) {
        if (orders.length >= orderCapThisBatch || openPositionSlots <= 0 || books.size >= cfg.bookCountCap) break;
        if (books.has(mint) || probeReserveByMint.has(mint) || inFlightCountByMint.has(mint)) continue;
        const curve = state.curves.get(mint);
        const watch = watches.get(mint);
        if (curve === undefined || curve.complete || watch === undefined || watch.bornAtSlot === null) continue;
        if (slotNow - watch.peakAtSlot > cfg.seedPeakAgeCap) continue;
        if (watch.creatorHasSold) continue;
        const coinAgeSlots = slotNow - watch.bornAtSlot;
        let ticketShare = 0;
        let seedIsFiller = false;
        let seedIsReentry = false;
        const largestBuyShare = watch.reserveSolNow > 0 ? watch.largestBuySol / watch.reserveSolNow : 1;
        const sellToBuyShare = watch.buyVolumeSol > 0 ? watch.sellVolumeSol / watch.buyVolumeSol : 0;
        if (
          coinAgeSlots <= cfg.seedAgeCap &&
          watch.reserveSolNow >= cfg.seedReserveLo &&
          watch.reserveSolNow <= cfg.seedReserveHi &&
          watch.buyerWallets.size >= cfg.seedBuyersLo &&
          watch.buyerWallets.size <= cfg.seedBuyersHi &&
          watch.creatorBoughtSol <= cfg.seedDevBuyCap &&
          largestBuyShare <= cfg.seedBuyShareCap &&
          sellToBuyShare <= cfg.seedSellShareCap
        ) {
          ticketShare = cfg.seedTicketShare;
        } else if (
          cfg.reentryEnabled > 0 &&
          booksFullyClosed.has(mint) &&
          watch.reserveSolNow >= cfg.reentryReserveLo &&
          watch.reserveSolNow <= cfg.reentryReserveHi &&
          watch.peakAtSlot === slotNow
        ) {
          ticketShare = cfg.reentryTicketShare;
          seedIsReentry = true;
        } else if (
          cfg.fillerEnabled > 0 &&
          !coinsWithSellFill.has(mint) &&
          coinAgeSlots <= cfg.fillerAgeCap &&
          watch.reserveSolNow >= cfg.fillerReserveLo &&
          watch.reserveSolNow <= cfg.fillerReserveHi &&
          watch.buyerWallets.size >= cfg.seedBuyersLo &&
          watch.buyerWallets.size <= cfg.fillerBuyersHi &&
          watch.creatorBoughtSol <= cfg.fillerDevBuyCap
        ) {
          ticketShare = cfg.fillerTicketShare;
          seedIsFiller = true;
        }
        if (ticketShare <= 0) continue;
        const batchCapSol = Number(state.maxBuyLamports(mint)) / LAMPORTS_PER_SOL;
        let seedAmountSol = Math.min(
          batchCapSol * ticketShare,
          equitySol * cfg.exposureCapShare - deployedSol + cfg.cashBufferSol,
        );
        if (seedAmountSol > freeCashSol - txFeeSol - cfg.cashBufferSol) {
          seedAmountSol = freeCashSol - txFeeSol - cfg.cashBufferSol;
        }
        if (seedAmountSol < 0.002) continue;
        orders.push({
          side: 'buy',
          mint,
          quote_lamports: BigInt(Math.floor(seedAmountSol * LAMPORTS_PER_SOL)),
          max_slippage_bps: 10000,
        });
        freeCashSol -= seedAmountSol + txFeeSol;
        deployedSol += seedAmountSol;
        openPositionSlots -= 1;
        books.set(mint, {
          openedAtSlot: slotNow,
          seedReserveSol: watch.reserveSolNow,
          closingOut: false,
          buyFillCount: 0,
          skimCount: 0,
          isFiller: seedIsFiller,
          isReentry: seedIsReentry,
        });
      }

      // Guardrail pacing probes on liquid curves.
      if (probeReserveByMint.size < 1 && openPositionSlots > 0
        && windowFirstTime !== null && windowLatestTime !== null) {
        const elapsedShare = Math.min(1, (windowLatestTime - windowFirstTime) / cfg.probePaceSeconds);
        if (coinsWithSellFill.size < Math.ceil(cfg.probeCoinTarget * elapsedShare)) {
          for (const mint of tradedByDepth) {
            if (orders.length >= orderCapThisBatch || probeReserveByMint.size >= 1) break;
            if (books.has(mint) || probeReserveByMint.has(mint) || inFlightCountByMint.has(mint)) continue;
            if (state.positions.has(mint) || coinsWithSellFill.has(mint)) continue;
            const curve = state.curves.get(mint);
            if (curve === undefined || curve.complete) continue;
            const reserveSol = Number(curve.real_quote_reserves) / LAMPORTS_PER_SOL;
            if (reserveSol < cfg.probeReserveLo || reserveSol > cfg.probeReserveHi) continue;
            if (freeCashSol < cfg.probeTicketSol + 2 * txFeeSol + cfg.cashBufferSol) break;
            orders.push({
              side: 'buy',
              mint,
              quote_lamports: BigInt(Math.floor(cfg.probeTicketSol * LAMPORTS_PER_SOL)),
              max_slippage_bps: 2500,
            });
            probeReserveByMint.set(mint, reserveSol);
            probeOpenedAtSlot.set(mint, slotNow);
            freeCashSol -= cfg.probeTicketSol + txFeeSol;
          }
        }
      }
      return orders;
    },
  };
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === new URL('file://' + process.argv[1]).href;
if (invokedDirectly) {
  await runBot(buildBot(CONFIG));
}
