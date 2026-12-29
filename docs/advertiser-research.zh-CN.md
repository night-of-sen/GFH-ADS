# 广告主调研备忘录

**建议先帮广告主判断一笔投放能否回本，再帮他们核对实际收入。** 准备开户时，选对市场、算出可承受的点击单价，能给首轮测试划定预算上限。广告上线后，先查清哪些订单漏报、重报，再决定哪些渠道值得追加预算。

本次先查公开项目的实现方式，再读 GitHub 上的提问、需求和故障报告。样本偏向使用电商插件和分析工具的技术团队。文中日期取自代码提交或原帖发布日。个案用于设计核查步骤，无法据此估算问题发生率。尚未开展广告主访谈，以下优先级有待验证。

## 从公开项目借鉴什么

- Google Ads 的示例先建预算，再把新广告系列设为暂停，待定向和广告就绪后才启用。站内可先生成计划、导出清单，再由账户持有人在官方后台复核并决定是否花钱。[Google Ads Python，2026-08-19](https://github.com/googleads/google-ads-python/blob/5effddffe48cb36504a1386bb375f918b223cffa/examples/basic_operations/add_campaigns.py#L99-L114)
- Google 的报表工具把查询、执行和结果保存分开。本站可先让用户导入汇总表，保留原始列名和币种，等实际样表足够多再评估自动同步。[Google Ads API Report Fetcher，2026-09-07](https://github.com/google/ads-api-report-fetcher/blob/01cdae356915a4e0445e34dce1b4cd39c19e8880/README.md)
- GrowthBook 将实验和流量分配联系起来。评估素材时应预先确定分组单位、主要指标和观察期，减少反复查看结果后提前停测的偏差。[GrowthBook，2026-11-20](https://github.com/growthbook/growthbook/blob/db1dbee2c68eddf628c6357a5ed3a545a3e1f0c5/README.md)
- Meta 商业开发套件单独适用平台许可。许可限定代码用于对接 Facebook 提供的服务和接口，复用前需核对平台政策并保留版权声明。[Meta SDK 许可，2023-09-13](https://github.com/meta/facebook-python-business-sdk/blob/8ee7d0cdb85910671e4045258121e66e06d05e87/LICENSE)

## 第一优先，开户前把钱和资格算清楚

一名商户通过支持人员反映，插件中填写每天 10 美元，广告账户却显示 10 卢布。原帖注明复现条件待确认。另有斯洛文尼亚商户称，计划覆盖的 20 个欧元区市场中，有 7 个未同步配送信息。用 `/tools/match/` 按受众国家和目标比较渠道后，还需逐项核实开户主体所在地、计费币种、店铺配送范围和商品准入。[商户转述，2021-06-15](https://github.com/woocommerce/google-listings-and-ads/issues/786) · [配送同步，2026-08-25](https://github.com/woocommerce/google-listings-and-ads/issues/3734)

在 `/tools/forecast/` 做一笔假设测算。每日投 50 美元，连续 7 天，平均点击成本 0.70 美元，预计买到 500 次点击。若成交率为 2%，客单价 80 美元，扣除商品、履约等变动成本后贡献率为 40%，每单可承担 32 美元广告费。预计 10 单贡献 320 美元，扣除广告费亏 30 美元。保本点击单价为 0.64 美元。即使平台显示销售额是广告费的 2.29 倍，这组条件下也应先降成本或改善转化。联盟推广另需将佣金乘以审核通过率，并查明品牌词竞价限制。

有投放者反映，销售目标搭配动态创意时，预约按钮遭拒。使用 `/tools/checklist/` 核查目标、素材格式和按钮组合，每个语种、版位各预览一次。保存计划后可在同一浏览器继续勾选，平台审核状态以后台为准。[Meta 按钮问题，2025-01-27](https://github.com/meta/facebook-python-business-sdk/issues/692)

## 第二优先，先对订单再调预算

有人准备投放时询问，仅靠 UTM 参数能否看到销售。另一位使用者发现，同一组付费搜索参数在两款分析工具中的渠道分类不同。用 `/tools/tracking/` 检查参数重复、缺失和误复制的点击标识，再从真实入口走完跳转、下单和支付，检查购买事件与来源能否关联。联盟链接沿用获准的跟踪格式。[Plausible 提问，2021-03-09](https://github.com/plausible/analytics/discussions/822) · [Umami 报告，2025-02-23](https://github.com/umami-software/umami/issues/3264)

Matomo 社区有人希望在同一份报表查看广告费用和点击率，也有人反映 Meta 有转化而站内对应订单为零。后者使用自建服务端同步模块，归因偏差的原因仍待核实。用 `/tools/performance/` 导入同币种报表，先对齐时区、转化定义、数据延迟和归因窗口，再比较获客成本及预算消耗进度。[报表需求，2024-05-10](https://github.com/matomo-org/matomo/issues/22204) · [归因差异，2026-10-07](https://github.com/matomo-org/matomo/issues/25458)

另一项需求是导出订单号以便去重。另一位商户报告，购买事件传回了父商品编号，而商品库按具体规格编号建档，导致交易明细无法匹配。用 `/tools/reconcile/` 按订单号比对商店实收与各渠道申报金额。若两个渠道各认领同一笔 80 美元订单，商店收入仍只计 80 美元。另查商品规格编号是否与商品库匹配。对账能定位差异，估计广告带来的新增销售还需对照实验。[订单号需求，2025-06-06](https://github.com/matomo-org/matomo/issues/23349) · [商品规格报告，2026-03-10](https://github.com/woocommerce/google-listings-and-ads/issues/3290)

## 下一轮验证

邀请首次投放者用实际商品完成一次选渠道、算保本价、核实币种的任务，记录独立完成率和出错步骤。再请投放团队用脱敏订单找出预设的重复归因和退款差额，记录漏检及误判。优先修复会改变预算决策的错误。待团队能随机分组、固定样本量并统一转化口径后，再用 `/tools/experiment/` 比较两版落地页的转化率和置信区间。
