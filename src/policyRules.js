// Public guidance is linked for human verification. These prompts are editorial
// screening rules, not a machine-readable copy of any provider's enforcement.
const google = (id) => 'https://support.google.com/adspolicy/answer/' + id + '?hl=en'
export const guidance = {
  google: ['Google Ads policies', google(6008942)],
  claims: ['Google misrepresentation policy', google(6020955)],
  destination: ['Google destination requirements', google(6368661)],
  personalization: ['Google personalized advertising', google(143465)],
  editorial: ['Google editorial requirements', google(6021546)],
  meta: ['Meta Advertising Standards', 'https://transparency.meta.com/policies/ad-standards/'],
  special: ['Meta special ad categories', 'https://www.facebook.com/business/help/298000447747885'],
  tiktok: [
    'TikTok advertising policies',
    'https://ads.tiktok.com/help/article/tiktok-advertising-policies-overview?lang=en',
  ],
  ftc: [
    'FTC disclosure guidance',
    'https://www.ftc.gov/business-guidance/resources/disclosures-101-social-media-influencers',
  ],
  coppa: [
    'FTC guidance on COPPA',
    'https://www.ftc.gov/business-guidance/privacy-security/childrens-privacy',
  ],
  health: [
    'FTC health claims guidance',
    'https://www.ftc.gov/business-guidance/resources/health-products-compliance-guidance',
  ],
  dsa: [
    'EU Digital Services Act, Articles 26 and 28',
    'https://eur-lex.europa.eu/eli/reg/2022/2065/oj/eng',
  ],
  cap: [
    'UK CAP Code',
    'https://www.asa.org.uk/codes-and-rulings/advertising-codes/non-broadcast-code.html',
  ],
  politics: [
    'TikTok political advertising rules',
    'https://ads.tiktok.com/help/article/tiktok-ads-policy-politics-government-and-elections/?lang=en',
  ],
}

export const euMarkets = new Set(
  'AT BE BG HR CY CZ DE DK EE ES FI FR GR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split(' '),
)

export const sectors = {
  general: { label: 'Other goods or services' },
  health: {
    label: 'Healthcare & medicines',
    term: /\b(?:prescription drugs?|online pharmac(?:y|ies)|medical treatment|diabetes|antidepressants?|cancer treatment|weight loss drugs?)\b/i,
    action:
      'Verify product authorization, pharmacy certification, permitted claims and country-specific prescription restrictions.',
    google: google(176031),
  },
  supplements: {
    label: 'Supplements & weight loss',
    term: /\b(?:dietary supplements?|weight loss|fat burner|slimming pills?|diet pills?|lose weight)\b/i,
    action:
      'Check every ingredient and substantiate the advertised outcome. Remove claims to treat disease or promise rapid weight changes.',
    google: google(176031),
  },
  finance: {
    label: 'Investments & crypto',
    term: /\b(?:crypto(?:currency)?|bitcoin|forex|investment returns?|stock trading|trading signals?)\b/i,
    action:
      'Check local financial promotion permissions and provider verification. Present material fees and loss risks before signup.',
    google: google(2464998),
  },
  credit: {
    label: 'Loans & credit',
    term: /\b(?:loans?|mortgages?|credit cards?|debt relief|credit repair|payday lending)\b/i,
    action:
      'Verify lender permissions and targeting limits. Show applicable rates, fees, repayment periods and qualification conditions.',
    google: google(2464998),
  },
  housing: {
    label: 'Housing',
    term: /\b(?:apartments? for rent|homes? for sale|rental housing|real estate listings?)\b/i,
    action:
      'Review fair housing obligations and eligibility criteria. Check that exclusions and location filters do not discriminate.',
  },
  jobs: {
    label: 'Employment',
    term: /\b(?:now hiring|we(?:'re| are) hiring|job openings?|apply for (?:a |the )?job|recruiting staff)\b/i,
    action:
      'Verify the role, employer and pay terms. Remove unjustified age, gender and other protected-trait restrictions.',
  },
  gambling: {
    label: 'Gambling & wagering',
    term: /\b(?:casino|sportsbook|sports betting|bet now|gambling|online poker|real money games?)\b/i,
    action:
      'Confirm operator licensing, channel authorization and permitted territories. Verify legal age controls and responsible gambling notices.',
    google: google(6018017),
  },
  alcohol: {
    label: 'Alcohol',
    term: /\b(?:beer|wine|vodka|whisk(?:e)?y|tequila|alcoholic drinks?|liquor)\b/i,
    action:
      'Confirm the permitted market, legal purchase age and delivery restrictions. Check the creative for unsafe consumption or appeal to minors.',
    google: google(6012382),
  },
  tobacco: {
    label: 'Tobacco & nicotine',
    term: /\b(?:cigarettes?|e-cigarettes?|tobacco|nicotine|vap(?:e|ing)|vapes?)\b/i,
    action:
      'Check explicit product bans, including devices, accessories and promoted destinations. Withhold the campaign where the offer is prohibited.',
    google: google(6014299),
  },
  politics: {
    label: 'Elections & political advocacy',
    term: /\b(?:vote for|voter registration|political campaign|election campaign|electoral candidate|ballot initiative)\b/i,
    action:
      'Check whether the platform accepts the campaign in this election period and market. Verify sponsor authorization and required notices.',
    google: google(6014595),
  },
  dating: {
    label: 'Dating & matchmaking',
    term: /\b(?:dating (?:site|app|service)|online dating|meet singles)\b/i,
    action:
      'Check age gates, dating-service certification and restrictions on sexual content or compensated arrangements.',
  },
  weapons: {
    label: 'Weapons & ammunition',
    term: /\b(?:firearms?|ammunition|handguns?|rifles?|gun sales?)\b/i,
    action:
      'Verify product and accessory restrictions before proceeding. Do not promote a sale where the channel or local rules prohibit it.',
    google: google(6014299),
  },
}

export const ages = {
  unknown: 'Not confirmed',
  child: 'Includes children under 13',
  teen: 'Youngest viewers are 13–17',
  adult: 'Youngest viewers are 18–20',
  older: 'Everyone is 21 or older',
}
export const targeting = {
  broad: 'Broad or contextual',
  profiling: 'Interests or behavior',
  custom: 'Customer list or retargeting',
  sensitive: 'Sensitive traits or health data',
}
export const formats = { text: 'Text', image: 'Image or carousel', video: 'Video or audio' }

// Quote only the matched phrase, never an arbitrary slice around it. Avoid
// free-form wildcards that might capture credentials or personal information.
export const copyRules = [
  {
    id: 'cure',
    title: 'Treatment or cure promise',
    pattern:
      /\b(?:miracle cure|guaranteed cure|cures? (?:your |all )?(?:diabetes|cancer|depression|diseases?|arthritis)|reverse diabetes|no side effects|clinically proven to cure)\b/i,
    why: 'A medical outcome or safety claim can mislead people and may require specific authorization.',
    action:
      'Remove unsupported treatment or safety claims and obtain a clinical and regulatory review of the remaining wording.',
    high: true,
  },
  {
    id: 'profit',
    title: 'Promised financial outcome',
    pattern:
      /\b(?:guaranteed (?:\d{1,4}% )?(?:income|profits?|returns?|earnings?|approval)|double your money|risk[- ]free (?:investment|profit|trading)|get rich quick|earn [£€$]?\d[\d,.]{0,12} (?:per |a )(?:day|week|month)|no credit check)\b/i,
    why: 'The promise may hide eligibility, risk or the likelihood of earning the advertised amount.',
    action:
      'Remove guarantees you cannot honor. Explain material risks, typical outcomes and eligibility with verifiable evidence.',
    high: true,
  },
  {
    id: 'guarantee',
    title: 'Absolute result claim',
    pattern:
      /\b(?:100\s*%\s*(?:guaranteed|effective|safe|success)|guaranteed results?|works every time|zero risk|instant results?|risk[- ]free|lose \d{1,3}\s*(?:kg|lbs?|pounds?) in \d{1,3} (?:days?|weeks?))\b/i,
    why: 'A universal or time-bound promise may overstate what buyers can expect.',
    action:
      'Substantiate the typical outcome and state relevant conditions. Remove unsupported guarantees.',
  },
  {
    id: 'deceptive',
    title: 'System alert or prize language',
    pattern:
      /\b(?:your device is infected|virus detected|system warning|account suspended|you(?: have|'ve)? won|claim your prize|click to remove virus)\b/i,
    why: 'The wording can imitate a device warning or falsely suggest the viewer has won a prize.',
    action:
      'Identify the advertiser and actual offer. Remove false notifications, fake controls and unsupported prize claims.',
    high: true,
  },
  {
    id: 'comparison',
    title: 'Comparative or scientific claim',
    pattern:
      /(?:#1\b|\b(?:number one|world(?:'s)? best|lowest price|best in the world|clinically proven|doctor recommended|FDA approved|official partner)\b)/i,
    why: 'Rankings, approvals and endorsements need evidence for this offer and market.',
    action: 'Document the source, scope, date and authorization or remove the assertion.',
  },
  {
    id: 'urgency',
    title: 'Scarcity or deadline',
    pattern:
      /\b(?:today only|last chance|limited time|only \d{1,4} left|ends tonight|while supplies last)\b/i,
    why: 'A deadline or quantity claim may outlast the underlying promotion.',
    action: 'Confirm inventory and the deadline in local time. Stop the ad when the offer ends.',
  },
  {
    id: 'offer',
    title: 'Pricing and renewal terms',
    pattern:
      /\b(?:free trial|free forever|no hidden fees|completely free|no strings attached|\d{1,3}\s*% off)\b/i,
    why: 'Trial pricing or savings may depend on conditions a customer cannot see in the ad.',
    action:
      'Match the price at checkout and disclose trial length, renewal price, cancellation steps and eligibility where applicable.',
  },
]
