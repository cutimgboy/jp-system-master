-- 005: 用户账户限制（禁止出入金 / 禁止交易）
-- 后台用户详情页高危操作：禁止出入金（入金接口拦截）/ 禁止交易（仅真实账户下单拦截）
-- 原因采用 reasonKey 落库（预设多语言 key，APP 报错按用户语言翻译），文案为翻译未命中时的兜底

ALTER TABLE `users`
  ADD COLUMN `depositBanStatus` tinyint NOT NULL DEFAULT 0 COMMENT '出入金限制：1-禁止出入金，0-未限制（后台用户详情高危操作）' AFTER `disableReason`,
  ADD COLUMN `depositBanReasonKey` varchar(64) NULL COMMENT '出入金限制原因标识（预设多语言 key，APP 入金报错按用户语言翻译）' AFTER `depositBanStatus`,
  ADD COLUMN `depositBanReason` varchar(255) NULL COMMENT '出入金限制原因文案（后台选择原因+补充说明，翻译未命中时兜底展示）' AFTER `depositBanReasonKey`,
  ADD COLUMN `tradeBanStatus` tinyint NOT NULL DEFAULT 0 COMMENT '交易限制：1-禁止交易（仅真实账户），0-未限制（后台用户详情高危操作）' AFTER `depositBanReason`,
  ADD COLUMN `tradeBanReasonKey` varchar(64) NULL COMMENT '交易限制原因标识（预设多语言 key，APP 下单报错按用户语言翻译）' AFTER `tradeBanStatus`,
  ADD COLUMN `tradeBanReason` varchar(255) NULL COMMENT '交易限制原因文案（后台选择原因+补充说明，翻译未命中时兜底展示）' AFTER `tradeBanReasonKey`;
