# OpenAffiliate commission checks

The weekly job pins the [OpenAffiliate registry](https://github.com/Affitor/open-affiliate) to one Git revision. It reads the registry README and the program YAML records from that revision in memory. No code in the registry runs. Each published offer links to the operator or network signup page and the specific YAML file used for evidence. The registry's verification date describes the offer. A later feed check only describes when this site checked the registry.

## Which records qualify

New offers need an active affiliate or referral program, a verification flag and valid verification date, an HTTPS operator or network page, and concrete terms. The adapter checks that the written percentage or cash amount agrees with the structured maximum, unit, currency and commission mode. It distinguishes starting rates, ceilings, ranges and fixed amounts. It skips mixed rewards, contradictory rates, uncertain terms and overlapping names in the AdToolBench feed. A program's currency, payment geography and language do not establish customer eligibility. New records therefore use an unspecified market.

## Existing terms and manual review

The original 208 programs include translated product tiers, country rules, tracking restrictions and special calculators. The evidence index in `scripts/openaffiliate-baseline.json` binds each original YAML file at [the reviewed registry revision](https://github.com/Affitor/open-affiliate/tree/8b4717e6387728234a88edef41498762562d0cfe/programs) to its curated group at [the original site revision](https://github.com/night-of-sen/GFH-ADS/blob/ca4cd8e/rates/commissions.json). Each digest covers the original YAML bytes followed by the compact JSON of the original group, excluding its table link. This lets the importer retain reviewed text only while the underlying evidence and associated display fields still match.

For a simple offer, the importer parses the amount on each run. For 21 other reviewed programs, named slots in the headline and terms map to specific product, currency or country rows. The `templates` digests bind those slots to the surrounding terms, payout details, eligibility, units and displayed row order. Each repeated price has to agree. Caps, cancellation periods and purchase thresholds stay fixed. The template excludes marketing descriptions, prompts and record timestamps. The program still needs a valid verification date at least as recent as the previous observation.

Four programs have evidence checks only. Housecall Pro reports conflicting ceilings for the brand and network. Invoice Data Extraction and ScrapingBee tie percentages to specific dollar caps. The VPSBG calculator uses fixed monthly tiers. The importer verifies the reviewed source is unchanged for these programs.

An unavailable program, unverified revision, incompatible change of scope or unparseable replacement retains the previous evidence and a review flag. A large loss of coverage rejects the import. Before changing a reviewed record, compare the program page, YAML and calculator assumptions. Preserve the prior observation and use a new identifier if the product, qualifying event or market changes. Never update a digest merely to silence a discrepancy.
