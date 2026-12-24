// Every tax figure and state rule, by year. No calculations here. How to add a year: docs/ARCHITECTURE.md.
// Sources: Rev. Proc. 2025-32 / 2026-35, Notice 2025-67 / 2026-66, Rev. Proc. 2025-19 / 2026-24, SSA.
export const RATES = [10, 12, 22, 24, 32, 35, 37];
// senior: extra deduction at 65+, shrinking by rate % of income over start. The law ends it after 2028: leave it out from 2029.
// eitc: earned income credit for 0, 1, 2 and 3+ children:
//   [pay for the full credit, full credit, fades from, joint, gone at, joint]
// prettier-ignore
export const FED = {
  2026: {
    starts: { single: [0,12400,50400,105700,201775,256225,640600], mfj: [0,24800,100800,211400,403550,512450,768700],
              hoh: [0,17700,67450,105700,201750,256200,640600], mfs: [0,12400,50400,105700,201775,256225,384350] },
    std: { single: 16100, mfj: 32200, hoh: 24150, mfs: 16100 }, aged: { single: 2050, mfj: 1650, hoh: 2050, mfs: 1650 },
    senior: { amount: 6000, rate: 6, start: { single: 75000, hoh: 75000, mfj: 150000 } },
    ctc: 2200, ctcRefund: 1700, ssBase: 184500,
    eitc: [[8680,664,10860,18140,19540,26820],[13020,4427,23890,31160,51593,58863],[18290,7316,23890,31160,58629,65899],[18290,8231,23890,31160,62974,70244]],
    k: 24500, k50: 8000, k60: 11250, kTotal: 72000, compCap: 360000, rothCatchupWage: 150000,
    ira: 7500, ira50: 1100, hsa: { self: 4400, family: 8750 }, fsa: 3400,
    roth: { single: [153000,168000], hoh: [153000,168000], mfj: [242000,252000], mfs: [0,10000] },
    trad: { single: [81000,91000], hoh: [81000,91000], mfj: [129000,149000], mfs: [0,10000] }, tradSpouse: [242000,252000],
  },
  2027: {
    starts: { single: [0,12800,52025,109125,208325,264550,661375], mfj: [0,25600,104050,218250,416650,529100,793650],
              hoh: [0,18250,69650,109100,208300,264550,661350], mfs: [0,12800,52025,109125,208325,264550,396825] },
    std: { single: 16600, mfj: 33200, hoh: 24925, mfs: 16600 }, aged: { single: 2100, mfj: 1700, hoh: 2100, mfs: 1700 },
    senior: { amount: 6000, rate: 6, start: { single: 75000, hoh: 75000, mfj: 150000 } },
    ctc: 2300, ctcRefund: 1800, ssBase: 192300,
    eitc: [[8960,685,11210,18730,20164,27684],[13450,4573,24660,32170,53277,60787],[18880,7552,24660,32170,60519,68029],[18880,8496,24660,32170,65002,72512]],
    k: 25500, k50: 8500, k60: 11750, kTotal: 75000, compCap: 375000, rothCatchupWage: 155000,
    ira: 7500, ira50: 1100, hsa: { self: 4500, family: 9000 }, fsa: 3500,
    roth: { single: [158000,173000], hoh: [158000,173000], mfj: [250000,260000], mfs: [0,10000] },
    trad: { single: [83000,93000], hoh: [83000,93000], mfj: [133000,153000], mfs: [0,10000] }, tradSpouse: [250000,260000],
  },
};

// Set by law and not adjusted each year. Rates in %.
export const FIXED = {
	socialSecurity: 6.2,
	medicare: 1.45,
	extraMedicare: { rate: 0.9, start: { single: 200000, hoh: 200000, mfj: 250000, mfs: 125000 } },
	hsa55: 1000,
	service15: 3000, // most a 403(b) can add in a year after 15 years of service (Pub. 571)
	dependentCare: { most: 7500, mfs: 3750 }, // per household, from 2026 (Pub. 15-B)
	// The child credit shrinks by $50 for each $1,000 of income over start.
	childCredit: { step: 50, start: { single: 200000, hoh: 200000, mfj: 400000, mfs: 200000 } }
};

// Only states checked against official sources are included.
// prettier-ignore
const STATES_2026 = {
  // Mass. General Laws c. 62 s. 3-6, and the DOR surtax page.
  MA: { n: 'Massachusetts',
        brackets: [[0,5],[1107750,9]],
        exempt: { single: 4400, mfs: 4400, hoh: 6800, mfj: 8800 }, aged: 700, dependent: 1000,
        payrollTaxCap: 2000, // deduction for Social Security and Medicare, per person
        // No tax up to a threshold, then at most rate % of income above it until upTo times the threshold.
        lowIncome: { single: 8000, family: 7600, rate: 10, upTo: 1.75 },
        dependentCare: { most: 5000, mfs: 2500 }, // follows the federal law of January 1, 2024 (c. 62 s. 1)
        youngChild: 440, eitcShare: 40, leave: .46 },
  // Oklahoma 2026 Form 511 instructions.
  OK: { n: 'Oklahoma',
        single: [[3750,2.5],[4900,3.5],[7200,4.5]], joint: [[7500,2.5],[9800,3.5],[14400,4.5]], // joint includes head of household
        std: { single: 6350, mfs: 6350, hoh: 9350, mfj: 12700 }, exempt: 1000,
        agedUpTo: { single: 15000, mfs: 12500, hoh: 19000, mfj: 25000 }, // one more exemption at 65+ up to this income
        childShare: 5, childUpTo: 100000,
        // Oklahoma still uses the 2020 federal credit (Rev. Proc. 2019-44). Same layout as eitc above.
        eitcShare: 5, eitc: [[7030,538,8790,14680,15820,21710],[10540,3584,19330,25220,41756,47646],[14800,5920,19330,25220,47440,53330],[14800,6660,19330,25220,50954,56844]] },
  other: { n: 'Another state' },
};
// Not published when added: the 2027 Massachusetts surtax threshold and Oklahoma's 2027 instructions. 2026's are used.
const STATES_2027 = { ...STATES_2026 };
export const STATES = { 2026: STATES_2026, 2027: STATES_2027 };
