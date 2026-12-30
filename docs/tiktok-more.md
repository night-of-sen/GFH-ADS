# TikTok advertiser case studies

## European campaigns published by TikTok

Each feed reads one public TikTok for Business case study. The article metadata identifies the country where the campaign ran and gives a publication date. The results section supplies the actual euro amounts. The weekly refresh checks those observations for changes. It does not assign the current week or publication year to an undated campaign.

| Market | Advertiser and source | Observations at import | Scope |
| --- | --- | --- | --- |
| Romania | [Mega Image](https://ads.tiktok.com/business/en-US/inspiration/mega-image-anniversary-case-study) | €0.86 CPM and €0.66 CPC | Anniversary campaign with 37,951 destination clicks and approximately 29.06 million impressions |
| Slovakia | [Profesia.sk](https://ads.tiktok.com/business/en-US/inspiration/profesia-carousel-video-ads-case-study) | €0.10 CPC in June and €0.01 CPC in July | Video ads generated 8,178 link clicks in June. Carousel and video ads generated 46,127 in July. The year is undisclosed. |
| Latvia | [Bite](https://ads.tiktok.com/business/en-US/inspiration/bite-latvia-customer-acquisition-performance-tiktok-ads-case-study?redirected=1) | €0.73 average CPM and €0.16 reduced CPC | Customer acquisition campaign with 7,527,197 impressions. TikTok reports a relative CPA change only, so the feed omits CPA. |

These figures describe individual campaigns. They should not be used as national market averages or as evidence that a change of format caused a change of price.

The importer checks the publisher, location, publication date, result labels, currency and count formatting. It checks that the rounded Romanian prices and traffic counts imply compatible spend ranges and that the two Slovak phases match the reported percentage changes. Only the publisher's stated prices are stored. A missing or ambiguous result fails the affected feed for review. Run the offline checks with `node --test test/tiktok-more.test.js`.

## Pakistan campaign reported by the advertiser's media buyer

[Adil Mumtaz's Wear Balaj case](https://adilmumtaz.com/work/wear-balaj) reports PKR 294.27 per TikTok-attributed order across 32 purchases. The store sold watches online in Pakistan. The TikTok Smart+ campaign ran from 2 to 6 November 2026 within a longer launch across Meta and TikTok.

The feed checks the TikTok figure against the rounded per-order cost and purchase count in the case summary. It excludes the combined launch spend, store-wide sales and individual ad figures. The media buyer connected the checkout form to ad tracking on 4 November, which may have affected attribution. Orders used cash on delivery. The study counted orders placed and did not verify delivery or returns.
