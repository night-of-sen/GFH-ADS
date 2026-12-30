# Historical Meta survey campaigns

Mildenberger and colleagues published their [PNAS study](https://pmc.ncbi.nlm.nih.gov/articles/PMC12318213/) in 2025. They ran Facebook campaigns to recruit participants during **June and July 2022**, with different schedules for each target. This feed retains those costs as archived survey recruitment evidence. A weekly check can pick up corrections to that edition. It cannot establish current prices or typical commercial advertising costs.

## Evidence and calculations

The collector reads Supplementary Table 6 on [page 22](https://pmc-oa-opendata.s3.amazonaws.com/PMC12318213.1/pnas.2415324122.sapp.pdf#page=22) and [page 23](https://pmc-oa-opendata.s3.amazonaws.com/PMC12318213.1/pnas.2415324122.sapp.pdf#page=23) of the article's public supplement. The authors also reference [Harvard Dataverse](https://doi.org/10.7910/DVN/YC97YF) for replication materials.

The table uses dollar signs without a currency code. The collector interprets these as USD, consistent with the dollar amounts in the study's recruitment protocol. It applies no exchange rate. The authors identify the campaigns as Facebook advertising and do not break out delivery by placement.

Each target has its own spend and link clicks. CPC divides total ad spend by clicks on the survey link. CPM divides 1,000 times that spend by impressions. In Anguilla, $614.76 bought 853 link clicks and 96,626 impressions, yielding $0.72070340 CPC and $6.36226275 CPM. The study reports missing respondent metadata for some initial links in Anguilla, Bermuda and the Bahamas. Neither calculation uses respondent demographics or survey completions.

## Coverage and exclusions

- Table 6 lists 55 targets. Four cover only parts of larger countries, namely Belize's cayes, San Andrés and Providencia, the Bay Islands of Honduras and Hawaii. The collector excludes them from country comparisons.
- Country codes follow the explicit target names in Table 6. The Bahamas uses BS. French Saint Martin uses MF and Dutch Sint Maarten uses SX.
- The remaining 51 markets have valid cost and link click counts. In 14 of them the table shows reach above impressions. The collector omits those CPM values and leaves the columns in their published order. That leaves 37 CPM observations.
- The superscript notes for San Andrés and Providencia and Puerto Rico mark estimates of reach. Neither CPC nor CPM uses reach as its denominator.

Run `node --test test/meta-survey.test.js` to check the source definitions, country mapping, arithmetic and exclusions.
