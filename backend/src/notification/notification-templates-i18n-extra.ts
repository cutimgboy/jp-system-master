/**
 * Push 模板补充语言包（独立文件，加载时由 notification-templates.ts 合并进种子）。
 * 覆盖语言：zh-TW / th / ms / id / fil / es / pt / tr / ru / hi / ko / ja / bn / ur
 * 说明：MP_* 6 个行情模板的 zh-TW / th / ms / id / fil / es / pt 已内置于主文件，此处不重复。
 * 约束：所有 {{xxx}} 插值占位必须原样保留；JPM Trading、USD、UTC+8、L{{level}} 等标识不翻译。
 */
export interface PushTemplateI18nEntry {
  title: string;
  body: string;
}

export type PushTemplateI18nPack = Record<string, PushTemplateI18nEntry>;

export const PUSH_TEMPLATE_I18N_EXTRA: Record<string, PushTemplateI18nPack> = {
  'zh-TW': {
    register_welcome: {
      title: '歡迎加入 JPM Trading',
      body: '完成新手啟航計畫，最高可領 {{bonusAmount}} 新人獎勵，快去開啟任務吧！',
    },
    password_changed: {
      title: '登入密碼已修改',
      body: '您的登入密碼已修改成功。如非本人操作，請立即聯絡客服。',
    },
    deposit_approved: {
      title: '入金到帳',
      body: '入金到帳：{{amount}} 已存入您的真實帳戶，快去開啟交易吧！',
    },
    deposit_rejected: {
      title: '入金審核未通過',
      body: '您的入金申請未通過審核：{{reason}}。如有疑問請聯絡客服。',
    },
    withdraw_paid: {
      title: '出金成功',
      body: '出金成功：{{amount}} 已打款至您的收款帳戶，請留意到帳通知。',
    },
    withdraw_rejected: {
      title: '出金審核未通過',
      body: '您的出金申請未通過審核：{{reason}}，資金已退回帳戶餘額。',
    },
    trade_opened: {
      title: '下單成功',
      body: '下單成功：{{direction}} {{symbol}}，投入 {{amount}}，{{duration}} 後結算。',
    },
    trade_settled_win: {
      title: '交易盈利',
      body: '恭喜！{{symbol}} 訂單結算盈利 {{pnl}}，已加入您的帳戶餘額。',
    },
    trade_settled_lose: {
      title: '訂單已結算',
      body: '{{symbol}} 訂單已結算，本單 {{pnl}}。行情機會常在，調整策略再出發。',
    },
    trade_first_real: {
      title: '首筆真實交易達成',
      body: '您已完成首筆真實交易，交易之旅正式啟航！繼續交易可解鎖更多獎勵。',
    },
    newbie_weekly_remainder: {
      title: '新人獎勵待領取',
      body: '新手啟航計畫提醒：您還有 {{remainAmount}} 新人獎勵待領取，完成任務即可到帳！',
    },
    newbie_task_done: {
      title: '任務完成',
      body: '任務完成！「{{taskName}}」已達成，{{rewardAmount}} 獎勵待領取。',
    },
    newbie_reward_claimed: {
      title: '新手獎勵到帳',
      body: '新手獎勵到帳：{{rewardAmount}} 已發放至您的贈金帳戶。',
    },
    newbie_expiring: {
      title: '新手計畫即將過期',
      body: '新手啟航計畫將於 {{daysLeft}} 天後結束，未領取的 {{remainAmount}} 獎勵將過期作廢，抓緊領取！',
    },
    challenge_intro: {
      title: '進階挑戰已解鎖',
      body: '新手啟航計畫已完成！「交易進階挑戰」已為您解鎖：本週/本月共 28 項任務，完成交易、入金與盈利目標，每月最高可得 {{monthlyPool}} USD 獎勵，立即挑戰！',
    },
    challenge_task_done: {
      title: '挑戰任務完成',
      body: '交易進階挑戰：「{{taskName}}」已達成，{{rewardAmount}} 獎勵待領取。注意：本期結束未領取將自動作廢，請盡快領取！',
    },
    challenge_reward_claimed: {
      title: '挑戰獎勵到帳',
      body: '挑戰獎勵 {{rewardAmount}} 已發放至您的贈金帳戶（進入待解鎖贈金，可取金額達標後自動解鎖，贈金不可出金）。',
    },
    challenge_week_remainder: {
      title: '本週挑戰獎勵待領取',
      body: '交易進階挑戰週報：您本週還有 {{remainAmount}} 獎勵可達成，本週日 24:00（UTC+8）後未領取部分將作廢，抓緊完成剩餘任務！',
    },
    challenge_month_remainder: {
      title: '本月挑戰獎勵待領取',
      body: '交易進階挑戰月報：您本月還有 {{remainAmount}} 獎勵可達成，月底重置後未領取部分將作廢，繼續加油！',
    },
    challenge_period_reset: {
      title: '新週期挑戰已開始',
      body: '交易進階挑戰新週期已開始！本週/本月任務已刷新，新的獎勵等你來挑戰，立即查看！',
    },
    invite_friend_demo_trade: {
      title: '好友交易進展',
      body: '您邀請的好友 {{friendNickname}} 已完成模擬交易，邀請獎勵更近一步！',
    },
    invite_friend_deposit: {
      title: '好友入金成功',
      body: '好消息！好友 {{friendNickname}} 完成首筆入金，去邀請頁查看可領取的獎勵吧。',
    },
    invite_friend_real_trade: {
      title: '好友真實交易',
      body: '好友 {{friendNickname}} 本週完成真實交易，交易返佣將持續累計，每週結算。',
    },
    invite_reward_claimable: {
      title: '邀請獎勵可領取',
      body: '邀請獎勵可領取：好友 {{friendNickname}} 已達成檔位，{{rewardAmount}} 獎勵待您領取！',
    },
    invite_reward_claimed: {
      title: '邀請獎勵到帳',
      body: '邀請獎勵到帳：{{rewardAmount}}（L{{level}} 檔位）已發放至您的帳戶餘額（現金，可直接交易或提現）。',
    },
    rebate_paid: {
      title: '交易返佣到帳',
      body: '交易返佣到帳：{{rebateAmount}}（本週 {{validOrders}} 筆有效交易貢獻）已存入您的帳戶。',
    },
    rebate_reversed: {
      title: '返佣調整通知',
      body: '返佣調整通知：{{period}} 週期返佣 {{rebateAmount}} 已沖正扣回，明細請見返佣頁。',
    },
    rebate_rejected: {
      title: '返佣審核未通過',
      body: '您本期交易返佣未通過審核：{{reason}}。如有疑問請聯絡客服。',
    },
    checkin_month_started: {
      title: '交易打卡挑戰開啟',
      body: '{{month}}月交易打卡挑戰開啟！完成交易即打卡，累計達標最高可得 {{rewardAmount}}。',
    },
    checkin_weekly_reminder: {
      title: '打卡提醒',
      body: '打卡提醒：本月已累計打卡 {{checkedCount}} 天，完成交易繼續打卡領獎勵！',
    },
    checkin_daily_reminder: {
      title: '今日還未打卡',
      body: '今日還未打卡：完成 1 筆交易即打卡成功，別斷了好習慣！',
    },
    checkin_success: {
      title: '打卡成功',
      body: '打卡成功！本月已累計 {{checkedCount}} 天，繼續加油領取檔位獎勵。',
    },
    checkin_reward_claimed: {
      title: '打卡獎勵到帳',
      body: '打卡獎勵到帳：{{tierName}}（{{rewardAmount}}）已發放至您的贈金帳戶。',
    },
    kyc_identity_approved: {
      title: '身份認證已通過',
      body: '身份認證已通過！您已解鎖完整交易功能，立即開啟交易。',
    },
    kyc_identity_rejected: {
      title: '身份認證未通過',
      body: '身份認證未通過：{{reason}}。請修改後重新提交。',
    },
    kyc_address_approved: {
      title: '地址認證已通過',
      body: '地址認證已通過，出金通道已為您開啟。',
    },
    kyc_address_rejected: {
      title: '地址認證未通過',
      body: '地址認證未通過：{{reason}}。請修改後重新提交。',
    },
    product_new_listed: {
      title: '新品種上線',
      body: '新品種上線：{{symbolName}}（{{symbol}}）現已開放交易，去搶先體驗！',
    },
    // MP_* 6 個行情模板的 zh-TW 已內置於主文件
  },
  th: {
    register_welcome: {
      title: 'ยินดีต้อนรับสู่ JPM Trading',
      body: 'ทำโปรแกรมเริ่มต้นสำหรับผู้ใหม่ให้สำเร็จ รับรางวัลสูงสุด {{bonusAmount}} เริ่มทำภารกิจเลย!',
    },
    password_changed: {
      title: 'เปลี่ยนรหัสผ่านแล้ว',
      body: 'รหัสผ่านเข้าสู่ระบบของคุณถูกเปลี่ยนเรียบร้อยแล้ว หากไม่ใช่คุณ โปรดติดต่อฝ่ายบริการลูกค้าทันที',
    },
    deposit_approved: {
      title: 'เงินฝากเข้าบัญชี',
      body: 'เงินฝากเข้าบัญชี: {{amount}} ถูกเพิ่มเข้าบัญชีจริงของคุณ เริ่มเทรดเลย!',
    },
    deposit_rejected: {
      title: 'เงินฝากไม่ผ่านการอนุมัติ',
      body: 'คำขอฝากเงินของคุณไม่ผ่านการอนุมัติ: {{reason}} หากมีข้อสงสัยโปรดติดต่อฝ่ายบริการลูกค้า',
    },
    withdraw_paid: {
      title: 'ถอนเงินสำเร็จ',
      body: 'ถอนเงินสำเร็จ: {{amount}} ถูกโอนเข้าบัญชีรับเงินของคุณแล้ว โปรดตรวจสอบการแจ้งเตือน',
    },
    withdraw_rejected: {
      title: 'การถอนเงินไม่ผ่านการอนุมัติ',
      body: 'คำขอถอนเงินของคุณไม่ผ่านการอนุมัติ: {{reason}} เงินถูกคืนเข้ายอดคงเหลือแล้ว',
    },
    trade_opened: {
      title: 'สั่งซื้อสำเร็จ',
      body: 'สั่งซื้อสำเร็จ: {{direction}} {{symbol}} ลงทุน {{amount}} ชำระผลใน {{duration}}',
    },
    trade_settled_win: {
      title: 'เทรดมีกำไร',
      body: 'ยินดีด้วย! ออเดอร์ {{symbol}} ชำระผลกำไร {{pnl}} เพิ่มเข้าบัญชีของคุณแล้ว',
    },
    trade_settled_lose: {
      title: 'ออเดอร์ชำระผลแล้ว',
      body: 'ออเดอร์ {{symbol}} ชำระผลแล้ว ผลลัพธ์ {{pnl}} ตลาดมีโอกาสเสมอ ปรับกลยุทธ์แล้วไปต่อ',
    },
    trade_first_real: {
      title: 'เทรดจริงครั้งแรกสำเร็จ',
      body: 'คุณทำการเทรดจริงครั้งแรกสำเร็จแล้ว! เทรดต่อเพื่อปลดล็อกรางวัลเพิ่มเติม',
    },
    newbie_weekly_remainder: {
      title: 'รางวัลผู้ใหม่รอรับ',
      body: 'แจ้งเตือนโปรแกรมผู้ใหม่: คุณยังมีรางวัล {{remainAmount}} รอรับ ทำภารกิจให้สำเร็จเพื่อรับทันที!',
    },
    newbie_task_done: {
      title: 'ภารกิจสำเร็จ',
      body: 'ภารกิจสำเร็จ! "{{taskName}}" บรรลุแล้ว รางวัล {{rewardAmount}} พร้อมให้รับ',
    },
    newbie_reward_claimed: {
      title: 'รางวัลผู้ใหม่เข้าบัญชี',
      body: 'รางวัลผู้ใหม่เข้าบัญชี: {{rewardAmount}} ถูกเพิ่มเข้าบัญชีโบนัสของคุณแล้ว',
    },
    newbie_expiring: {
      title: 'โปรแกรมผู้ใหม่ใกล้หมดอายุ',
      body: 'โปรแกรมผู้ใหม่จะสิ้นสุดใน {{daysLeft}} วัน รางวัล {{remainAmount}} ที่ยังไม่ได้รับจะหมดอายุ รีบรับเลย!',
    },
    challenge_intro: {
      title: 'ปลดล็อกภารกิจขั้นสูง',
      body: 'โปรแกรมผู้ใหม่เสร็จสิ้น! "ภารกิจเทรดขั้นสูง" ถูกปลดล็อกแล้ว: 28 ภารกิจรายสัปดาห์/รายเดือน ด้านการเทรด ฝากเงิน และเป้ากำไร สูงสุด {{monthlyPool}} USD ต่อเดือน เริ่มเลย!',
    },
    challenge_task_done: {
      title: 'ภารกิจสำเร็จ',
      body: 'ภารกิจเทรดขั้นสูง: "{{taskName}}" บรรลุแล้ว รางวัล {{rewardAmount}} พร้อมให้รับ หมายเหตุ: ไม่รับภายในสิ้นรอบจะหมดอายุ โปรดรับโดยเร็ว!',
    },
    challenge_reward_claimed: {
      title: 'รางวัลภารกิจเข้าบัญชี',
      body: 'รางวัลภารกิจ {{rewardAmount}} ถูกเพิ่มเข้าบัญชีโบนัสของคุณแล้ว (เข้าสถานะรอปลดล็อก จะปลดล็อกอัตโนมัติเมื่อยอดถอนได้ถึงเกณฑ์ โบนัสไม่สามารถถอนได้)',
    },
    challenge_week_remainder: {
      title: 'รางวัลภารกิจสัปดาห์นี้รอรับ',
      body: 'รายงานสัปดาห์ภารกิจเทรดขั้นสูง: คุณยังสามารถทำรางวัลได้อีก {{remainAmount}} ในสัปดาห์นี้ ส่วนที่ยังไม่รับจะหมดอายุหลังวันอาทิตย์ 24:00 (UTC+8) รีบทำภารกิจที่เหลือ!',
    },
    challenge_month_remainder: {
      title: 'รางวัลภารกิจเดือนนี้รอรับ',
      body: 'รายงานเดือนภารกิจเทรดขั้นสูง: คุณยังสามารถทำรางวัลได้อีก {{remainAmount}} ในเดือนนี้ ส่วนที่ยังไม่รับจะหมดอายุเมื่อสิ้นเดือน สู้ต่อไป!',
    },
    challenge_period_reset: {
      title: 'รอบใหม่ของภารกิจเริ่มแล้ว',
      body: 'รอบใหม่ของภารกิจเทรดขั้นสูงเริ่มแล้ว! ภารกิจรายสัปดาห์/รายเดือนรีเฟรชแล้ว รางวัลใหม่รอคุณอยู่ ดูเลย!',
    },
    invite_friend_demo_trade: {
      title: 'ความคืบหน้าของเพื่อน',
      body: 'เพื่อน {{friendNickname}} ที่คุณเชิญได้เทรดทดลองแล้ว รางวัลเชิญอยู่ใกล้แค่เอื้อม!',
    },
    invite_friend_deposit: {
      title: 'เพื่อนฝากเงินสำเร็จ',
      body: 'ข่าวดี! เพื่อน {{friendNickname}} ฝากเงินครั้งแรกแล้ว ไปที่หน้าเชิญเพื่อนเพื่อรับรางวัลเลย',
    },
    invite_friend_real_trade: {
      title: 'เพื่อนเทรดจริง',
      body: 'เพื่อน {{friendNickname}} เทรดจริงในสัปดาห์นี้ ค่าคอมมิชชันจะสะสมต่อเนื่องและจ่ายรายสัปดาห์',
    },
    invite_reward_claimable: {
      title: 'รางวัลเชิญพร้อมรับ',
      body: 'รางวัลเชิญพร้อมรับ: เพื่อน {{friendNickname}} ถึงระดับใหม่แล้ว รางวัล {{rewardAmount}} รอคุณรับ!',
    },
    invite_reward_claimed: {
      title: 'รางวัลเชิญเข้าบัญชี',
      body: 'รางวัลเชิญเข้าบัญชี: {{rewardAmount}} (ระดับ L{{level}}) เข้ายอดคงเหลือบัญชีของคุณแล้ว (เงินสด ใช้เทรดหรือถอนได้)',
    },
    rebate_paid: {
      title: 'ค่าคอมมิชชันเข้าบัญชี',
      body: 'ค่าคอมมิชชันเข้าบัญชี: {{rebateAmount}} (จาก {{validOrders}} ออเดอร์ที่ใช้ได้ในสัปดาห์นี้) เข้าบัญชีคุณแล้ว',
    },
    rebate_reversed: {
      title: 'แจ้งปรับปรุงค่าคอมมิชชัน',
      body: 'แจ้งปรับปรุงค่าคอมมิชชัน: ค่าคอมมิชชันรอบ {{period}} จำนวน {{rebateAmount}} ถูกเรียกคืนแล้ว ดูรายละเอียดที่หน้าค่าคอมมิชชัน',
    },
    rebate_rejected: {
      title: 'ค่าคอมมิชชันไม่ผ่านการอนุมัติ',
      body: 'ค่าคอมมิชชันรอบนี้ของคุณไม่ผ่านการอนุมัติ: {{reason}} หากมีข้อสงสัยโปรดติดต่อฝ่ายบริการลูกค้า',
    },
    checkin_month_started: {
      title: 'เริ่มภารกิจเช็คอินเทรด',
      body: 'ภารกิจเช็คอินเทรดเดือน {{month}} เริ่มแล้ว! เทรดเพื่อเช็คอิน สะสมครบรับสูงสุด {{rewardAmount}}',
    },
    checkin_weekly_reminder: {
      title: 'แจ้งเตือนเช็คอิน',
      body: 'แจ้งเตือนเช็คอิน: เดือนนี้เช็คอินแล้ว {{checkedCount}} วัน เทรดต่อเนื่องเพื่อรับรางวัล!',
    },
    checkin_daily_reminder: {
      title: 'วันนี้ยังไม่ได้เช็คอิน',
      body: 'วันนี้ยังไม่ได้เช็คอิน: ทำ 1 ออเดอร์ให้สำเร็จเพื่อเช็คอิน อย่าขาดนิสัยที่ดีนะ!',
    },
    checkin_success: {
      title: 'เช็คอินสำเร็จ',
      body: 'เช็คอินสำเร็จ! เดือนนี้สะสม {{checkedCount}} วัน สู้ต่อเพื่อรับรางวัลระดับ!',
    },
    checkin_reward_claimed: {
      title: 'รางวัลเช็คอินเข้าบัญชี',
      body: 'รางวัลเช็คอินเข้าบัญชี: {{tierName}} ({{rewardAmount}}) ถูกเพิ่มเข้าบัญชีโบนัสของคุณแล้ว',
    },
    kyc_identity_approved: {
      title: 'ยืนยันตัวตนผ่านแล้ว',
      body: 'ยืนยันตัวตนผ่านแล้ว! คุณปลดล็อกฟีเจอร์เทรดครบถ้วนแล้ว เริ่มเทรดเลย',
    },
    kyc_identity_rejected: {
      title: 'ยืนยันตัวตนไม่ผ่าน',
      body: 'ยืนยันตัวตนไม่ผ่าน: {{reason}} โปรดแก้ไขและส่งใหม่อีกครั้ง',
    },
    kyc_address_approved: {
      title: 'ยืนยันที่อยู่ผ่านแล้ว',
      body: 'ยืนยันที่อยู่ผ่านแล้ว ช่องทางถอนเงินเปิดให้คุณแล้ว',
    },
    kyc_address_rejected: {
      title: 'ยืนยันที่อยู่ไม่ผ่าน',
      body: 'ยืนยันที่อยู่ไม่ผ่าน: {{reason}} โปรดแก้ไขและส่งใหม่อีกครั้ง',
    },
    product_new_listed: {
      title: 'สินค้าใหม่เปิดตัว',
      body: 'สินค้าใหม่เปิดตัว: {{symbolName}} ({{symbol}}) เปิดให้เทรดแล้ว ไปลองก่อนใคร!',
    },
  },
  ms: {
    register_welcome: {
      title: 'Selamat datang ke JPM Trading',
      body: 'Lengkapkan Program Permulaan untuk menerima ganjaran sehingga {{bonusAmount}}. Mulakan sekarang!',
    },
    password_changed: {
      title: 'Kata laluan ditukar',
      body: 'Kata laluan log masuk anda telah ditukar. Jika ini bukan anda, hubungi sokongan segera.',
    },
    deposit_approved: {
      title: 'Deposit dikreditkan',
      body: 'Deposit dikreditkan: {{amount}} telah ditambah ke akaun sebenar anda. Mula dagang sekarang!',
    },
    deposit_rejected: {
      title: 'Deposit tidak diluluskan',
      body: 'Deposit anda tidak diluluskan: {{reason}}. Hubungi sokongan jika ada pertanyaan.',
    },
    withdraw_paid: {
      title: 'Pengeluaran dibayar',
      body: 'Pengeluaran dibayar: {{amount}} telah dihantar ke akaun pembayaran anda.',
    },
    withdraw_rejected: {
      title: 'Pengeluaran tidak diluluskan',
      body: 'Pengeluaran anda tidak diluluskan: {{reason}}. Dana telah dikembalikan ke baki anda.',
    },
    trade_opened: {
      title: 'Pesanan dibuat',
      body: 'Pesanan dibuat: {{direction}} {{symbol}}, modal {{amount}}, penyelesaian dalam {{duration}}.',
    },
    trade_settled_win: {
      title: 'Keuntungan dagangan',
      body: 'Tahniah! Pesanan {{symbol}} anda diselesaikan dengan keuntungan {{pnl}}, dikreditkan ke baki anda.',
    },
    trade_settled_lose: {
      title: 'Pesanan diselesaikan',
      body: 'Pesanan {{symbol}} anda diselesaikan dengan {{pnl}}. Pasaran sentiasa menawarkan peluang baharu.',
    },
    trade_first_real: {
      title: 'Dagangan sebenar pertama selesai',
      body: 'Anda telah menyelesaikan dagangan sebenar pertama! Terus berdagang untuk membuka lebih banyak ganjaran.',
    },
    newbie_weekly_remainder: {
      title: 'Ganjaran pemula menunggu',
      body: 'Peringatan Program Pemula: anda masih mempunyai {{remainAmount}} ganjaran untuk dituntut. Selesaikan tugasan untuk mendapatkannya!',
    },
    newbie_task_done: {
      title: 'Tugasan selesai',
      body: 'Tugasan selesai: "{{taskName}}"! Ganjaran {{rewardAmount}} sedia untuk dituntut.',
    },
    newbie_reward_claimed: {
      title: 'Ganjaran pemula dikreditkan',
      body: 'Ganjaran pemula dikreditkan: {{rewardAmount}} telah ditambah ke baki bonus anda.',
    },
    newbie_expiring: {
      title: 'Program Pemula akan tamat',
      body: 'Program Pemula anda tamat dalam {{daysLeft}} hari. Ganjaran {{remainAmount}} yang belum dituntut akan luput — tuntut sekarang!',
    },
    challenge_intro: {
      title: 'Cabaran Lanjutan dibuka',
      body: 'Program Pemula selesai! "Cabaran Dagangan" kini dibuka: 28 tugasan mingguan/bulanan merangkumi sasaran dagangan, deposit dan keuntungan — sehingga {{monthlyPool}} USD sebulan. Mulakan sekarang!',
    },
    challenge_task_done: {
      title: 'Tugasan cabaran selesai',
      body: 'Cabaran Dagangan: "{{taskName}}" dicapai! Ganjaran {{rewardAmount}} sedia untuk dituntut. Nota: ganjaran yang tidak dituntut akan luput pada akhir tempoh — tuntut segera!',
    },
    challenge_reward_claimed: {
      title: 'Ganjaran cabaran dikreditkan',
      body: 'Ganjaran cabaran {{rewardAmount}} telah dikreditkan ke akaun bonus anda (masuk status menunggu buka, dibuka automatik apabila baki boleh keluar memenuhi syarat; bonus tidak boleh dikeluarkan).',
    },
    challenge_week_remainder: {
      title: 'Ganjaran cabaran mingguan menunggu',
      body: 'Laporan mingguan Cabaran Dagangan: {{remainAmount}} ganjaran masih boleh dicapai minggu ini. Ganjaran yang tidak dituntut luput selepas Ahad 24:00 (UTC+8) — selesaikan tugasan segera!',
    },
    challenge_month_remainder: {
      title: 'Ganjaran cabaran bulanan menunggu',
      body: 'Laporan bulanan Cabaran Dagangan: {{remainAmount}} ganjaran masih boleh dicapai bulan ini. Ganjaran yang tidak dituntut luput pada akhir bulan — teruskan usaha!',
    },
    challenge_period_reset: {
      title: 'Tempoh cabaran baharu bermula',
      body: 'Tempoh baharu Cabaran Dagangan telah bermula! Tugasan mingguan/bulanan dikemas kini — ganjaran baharu menanti anda. Semak sekarang!',
    },
    invite_friend_demo_trade: {
      title: 'Aktiviti rakan',
      body: 'Rakan anda {{friendNickname}} telah menyelesaikan dagangan demo — satu langkah lagi ke ganjaran jemputan!',
    },
    invite_friend_deposit: {
      title: 'Rakan telah mendeposit',
      body: 'Berita baik! Rakan anda {{friendNickname}} membuat deposit pertama. Semak ganjaran jemputan sekarang.',
    },
    invite_friend_real_trade: {
      title: 'Dagangan sebenar rakan',
      body: 'Rakan anda {{friendNickname}} membuat dagangan sebenar minggu ini. Rebat terus terkumpul setiap minggu.',
    },
    invite_reward_claimable: {
      title: 'Ganjaran jemputan sedia',
      body: 'Ganjaran jemputan sedia: {{friendNickname}} mencapai tahap baharu. {{rewardAmount}} menanti anda!',
    },
    invite_reward_claimed: {
      title: 'Ganjaran jemputan dikreditkan',
      body: 'Ganjaran jemputan dikreditkan: {{rewardAmount}} (tahap L{{level}}) ditambah ke baki akaun anda (tunai, boleh dagang atau pengeluaran).',
    },
    rebate_paid: {
      title: 'Rebat dikreditkan',
      body: 'Rebat dikreditkan: {{rebateAmount}} (daripada {{validOrders}} dagangan sah minggu ini) telah ditambah ke akaun anda.',
    },
    rebate_reversed: {
      title: 'Pelarasan rebat',
      body: 'Notis pelarasan: rebat {{rebateAmount}} untuk {{period}} telah diterbalikkan. Lihat halaman rebat untuk butiran.',
    },
    rebate_rejected: {
      title: 'Rebat tidak diluluskan',
      body: 'Rebat minggu ini tidak diluluskan: {{reason}}. Hubungi sokongan jika ada pertanyaan.',
    },
    checkin_month_started: {
      title: 'Cabaran daftar masuk bermula',
      body: 'Cabaran daftar masuk dagangan {{month}} telah bermula! Berdagang untuk daftar masuk dan peroleh sehingga {{rewardAmount}}.',
    },
    checkin_weekly_reminder: {
      title: 'Peringatan daftar masuk',
      body: 'Peringatan daftar masuk: {{checkedCount}} hari didaftar masuk bulan ini. Terus berdagang untuk memperoleh ganjaran!',
    },
    checkin_daily_reminder: {
      title: 'Belum daftar masuk hari ini',
      body: 'Belum daftar masuk hari ini: selesaikan 1 dagangan untuk daftar masuk. Kekalkan momentum!',
    },
    checkin_success: {
      title: 'Telah daftar masuk',
      body: 'Telah daftar masuk! {{checkedCount}} hari bulan ini — teruskan untuk membuka ganjaran tahap.',
    },
    checkin_reward_claimed: {
      title: 'Ganjaran daftar masuk dikreditkan',
      body: 'Ganjaran daftar masuk dikreditkan: {{tierName}} ({{rewardAmount}}) ditambah ke baki bonus anda.',
    },
    kyc_identity_approved: {
      title: 'Identiti disahkan',
      body: 'Pengesahan identiti diluluskan! Semua ciri dagangan penuh telah dibuka — mula berdagang sekarang.',
    },
    kyc_identity_rejected: {
      title: 'Pengesahan identiti gagal',
      body: 'Pengesahan identiti gagal: {{reason}}. Sila betulkan dan hantar semula.',
    },
    kyc_address_approved: {
      title: 'Alamat disahkan',
      body: 'Pengesahan alamat diluluskan. Pengeluaran kini tersedia untuk anda.',
    },
    kyc_address_rejected: {
      title: 'Pengesahan alamat gagal',
      body: 'Pengesahan alamat gagal: {{reason}}. Sila betulkan dan hantar semula.',
    },
    product_new_listed: {
      title: 'Instrumen baharu disenaraikan',
      body: 'Instrumen baharu disenaraikan: {{symbolName}} ({{symbol}}) kini dibuka untuk dagangan!',
    },
  },
  id: {
    register_welcome: {
      title: 'Selamat datang ke JPM Trading',
      body: 'Selesaikan Program Pemula untuk menerima hadiah hingga {{bonusAmount}}. Mulai sekarang!',
    },
    password_changed: {
      title: 'Kata sandi diubah',
      body: 'Kata sandi login Anda telah diubah. Jika bukan Anda, segera hubungi dukungan.',
    },
    deposit_approved: {
      title: 'Deposit dikreditkan',
      body: 'Deposit dikreditkan: {{amount}} telah ditambahkan ke akun riil Anda. Mulai trading sekarang!',
    },
    deposit_rejected: {
      title: 'Deposit tidak disetujui',
      body: 'Deposit Anda tidak disetujui: {{reason}}. Hubungi dukungan jika ada pertanyaan.',
    },
    withdraw_paid: {
      title: 'Penarikan dibayar',
      body: 'Penarikan dibayar: {{amount}} telah dikirim ke akun penerima Anda.',
    },
    withdraw_rejected: {
      title: 'Penarikan tidak disetujui',
      body: 'Penarikan Anda tidak disetujui: {{reason}}. Dana telah dikembalikan ke saldo Anda.',
    },
    trade_opened: {
      title: 'Pesanan berhasil',
      body: 'Pesanan berhasil: {{direction}} {{symbol}}, modal {{amount}}, selesai dalam {{duration}}.',
    },
    trade_settled_win: {
      title: 'Profit trading',
      body: 'Selamat! Pesanan {{symbol}} Anda selesai dengan profit {{pnl}}, dikreditkan ke saldo Anda.',
    },
    trade_settled_lose: {
      title: 'Pesanan selesai',
      body: 'Pesanan {{symbol}} Anda selesai dengan {{pnl}}. Pasar selalu menawarkan peluang baru.',
    },
    trade_first_real: {
      title: 'Trading riil pertama selesai',
      body: 'Anda telah menyelesaikan trading riil pertama! Terus trading untuk membuka lebih banyak hadiah.',
    },
    newbie_weekly_remainder: {
      title: 'Hadiah pemula menunggu',
      body: 'Pengingat Program Pemula: Anda masih memiliki {{remainAmount}} hadiah untuk diklaim. Selesaikan tugas untuk mendapatkannya!',
    },
    newbie_task_done: {
      title: 'Tugas selesai',
      body: 'Tugas selesai: "{{taskName}}"! Hadiah {{rewardAmount}} siap diklaim.',
    },
    newbie_reward_claimed: {
      title: 'Hadiah pemula dikreditkan',
      body: 'Hadiah pemula dikreditkan: {{rewardAmount}} telah ditambahkan ke saldo bonus Anda.',
    },
    newbie_expiring: {
      title: 'Program Pemula akan berakhir',
      body: 'Program Pemula Anda berakhir dalam {{daysLeft}} hari. Hadiah {{remainAmount}} yang belum diklaim akan hangus — klaim sekarang!',
    },
    challenge_intro: {
      title: 'Tantangan Lanjutan terbuka',
      body: 'Program Pemula selesai! "Tantangan Trading" kini terbuka: 28 tugas mingguan/bulanan mencakup target trading, deposit, dan profit — hingga {{monthlyPool}} USD per bulan. Mulai sekarang!',
    },
    challenge_task_done: {
      title: 'Tugas tantangan selesai',
      body: 'Tantangan Trading: "{{taskName}}" tercapai! Hadiah {{rewardAmount}} siap diklaim. Catatan: hadiah yang tidak diklaim hangus di akhir periode — segera klaim!',
    },
    challenge_reward_claimed: {
      title: 'Hadiah tantangan dikreditkan',
      body: 'Hadiah tantangan {{rewardAmount}} telah dikreditkan ke akun bonus Anda (masuk status menunggu buka, otomatis terbuka saat saldo yang dapat ditarik memenuhi syarat; bonus tidak dapat ditarik).',
    },
    challenge_week_remainder: {
      title: 'Hadiah tantangan mingguan menunggu',
      body: 'Laporan mingguan Tantangan Trading: {{remainAmount}} hadiah masih dapat dicapai minggu ini. Hadiah yang tidak diklaim hangus setelah Minggu 24:00 (UTC+8) — selesaikan tugas sekarang!',
    },
    challenge_month_remainder: {
      title: 'Hadiah tantangan bulanan menunggu',
      body: 'Laporan bulanan Tantangan Trading: {{remainAmount}} hadiah masih dapat dicapai bulan ini. Hadiah yang tidak diklaim hangus di akhir bulan — teruskan!',
    },
    challenge_period_reset: {
      title: 'Periode tantangan baru dimulai',
      body: 'Periode baru Tantangan Trading telah dimulai! Tugas mingguan/bulanan diperbarui — hadiah baru menanti Anda. Lihat sekarang!',
    },
    invite_friend_demo_trade: {
      title: 'Aktivitas teman',
      body: 'Teman Anda {{friendNickname}} menyelesaikan trading demo — selangkah lebih dekat ke hadiah undangan!',
    },
    invite_friend_deposit: {
      title: 'Teman berhasil deposit',
      body: 'Kabar baik! Teman Anda {{friendNickname}} melakukan deposit pertama. Cek hadiah undangan sekarang.',
    },
    invite_friend_real_trade: {
      title: 'Trading riil teman',
      body: 'Teman Anda {{friendNickname}} melakukan trading riil minggu ini. Rebate terus terakumulasi setiap minggu.',
    },
    invite_reward_claimable: {
      title: 'Hadiah undangan siap',
      body: 'Hadiah undangan siap: {{friendNickname}} mencapai tier baru. {{rewardAmount}} menanti Anda!',
    },
    invite_reward_claimed: {
      title: 'Hadiah undangan dikreditkan',
      body: 'Hadiah undangan dikreditkan: {{rewardAmount}} (tier L{{level}}) ditambahkan ke saldo akun Anda (tunai, bisa untuk trading atau penarikan).',
    },
    rebate_paid: {
      title: 'Rebate dikreditkan',
      body: 'Rebate dikreditkan: {{rebateAmount}} (dari {{validOrders}} trading valid minggu ini) telah ditambahkan ke akun Anda.',
    },
    rebate_reversed: {
      title: 'Penyesuaian rebate',
      body: 'Pemberitahuan penyesuaian: rebate {{rebateAmount}} untuk {{period}} telah dibalik. Lihat halaman rebate untuk detail.',
    },
    rebate_rejected: {
      title: 'Rebate tidak disetujui',
      body: 'Rebate minggu ini tidak disetujui: {{reason}}. Hubungi dukungan jika ada pertanyaan.',
    },
    checkin_month_started: {
      title: 'Tantangan check-in dimulai',
      body: 'Tantangan check-in trading {{month}} telah dimulai! Trading untuk check-in dan dapatkan hingga {{rewardAmount}}.',
    },
    checkin_weekly_reminder: {
      title: 'Pengingat check-in',
      body: 'Pengingat check-in: {{checkedCount}} hari check-in bulan ini. Terus trading untuk mendapat hadiah!',
    },
    checkin_daily_reminder: {
      title: 'Belum check-in hari ini',
      body: 'Belum check-in hari ini: selesaikan 1 trading untuk check-in. Jaga konsistensi!',
    },
    checkin_success: {
      title: 'Check-in berhasil',
      body: 'Check-in berhasil! {{checkedCount}} hari bulan ini — teruskan untuk membuka hadiah tier.',
    },
    checkin_reward_claimed: {
      title: 'Hadiah check-in dikreditkan',
      body: 'Hadiah check-in dikreditkan: {{tierName}} ({{rewardAmount}}) ditambahkan ke saldo bonus Anda.',
    },
    kyc_identity_approved: {
      title: 'Identitas terverifikasi',
      body: 'Verifikasi identitas disetujui! Semua fitur trading penuh terbuka — mulai trading sekarang.',
    },
    kyc_identity_rejected: {
      title: 'Verifikasi identitas gagal',
      body: 'Verifikasi identitas gagal: {{reason}}. Perbaiki dan kirim ulang.',
    },
    kyc_address_approved: {
      title: 'Alamat terverifikasi',
      body: 'Verifikasi alamat disetujui. Penarikan kini tersedia untuk Anda.',
    },
    kyc_address_rejected: {
      title: 'Verifikasi alamat gagal',
      body: 'Verifikasi alamat gagal: {{reason}}. Perbaiki dan kirim ulang.',
    },
    product_new_listed: {
      title: 'Instrumen baru terdaftar',
      body: 'Instrumen baru terdaftar: {{symbolName}} ({{symbol}}) kini dibuka untuk trading!',
    },
  },
  fil: {
    register_welcome: {
      title: 'Maligayang pagdating sa JPM Trading',
      body: 'Kumpletuhin ang Newbie Program para makakuha ng hanggang {{bonusAmount}}. Simulan na!',
    },
    password_changed: {
      title: 'Nagbago ang password',
      body: 'Nagbago na ang password ng iyong login. Kung hindi ikaw ang gumawa nito, makipag-ugnayan agad sa suporta.',
    },
    deposit_approved: {
      title: 'Na-kredito ang deposito',
      body: 'Na-kredito ang deposito: naidagdag na ang {{amount}} sa iyong real account. Simulan nang mag-trade!',
    },
    deposit_rejected: {
      title: 'Hindi naaprubahan ang deposito',
      body: 'Hindi naaprubahan ang iyong deposito: {{reason}}. Makipag-ugnayan sa suporta kung may tanong.',
    },
    withdraw_paid: {
      title: 'Nabayaran ang withdrawal',
      body: 'Nabayaran ang withdrawal: naipadala na ang {{amount}} sa iyong payout account.',
    },
    withdraw_rejected: {
      title: 'Hindi naaprubahan ang withdrawal',
      body: 'Hindi naaprubahan ang iyong withdrawal: {{reason}}. Naibalik na ang pondo sa iyong balanse.',
    },
    trade_opened: {
      title: 'Nailagay ang order',
      body: 'Nailagay ang order: {{direction}} {{symbol}}, puhunan {{amount}}, masesettle sa {{duration}}.',
    },
    trade_settled_win: {
      title: 'Tubo sa trade',
      body: 'Binabati kita! Na-settle ang iyong {{symbol}} order na may tubong {{pnl}}, naikredito sa iyong balanse.',
    },
    trade_settled_lose: {
      title: 'Na-settle ang order',
      body: 'Na-settle ang iyong {{symbol}} order na may {{pnl}}. Laging may bagong oportunidad sa merkado.',
    },
    trade_first_real: {
      title: 'Nakumpleto ang unang real trade',
      body: 'Nakumpleto mo ang iyong unang real trade! Magpatuloy sa pag-trade para mag-unlock ng mas maraming reward.',
    },
    newbie_weekly_remainder: {
      title: 'Naghihintay ang newbie reward',
      body: 'Paalala ng Newbie Program: may {{remainAmount}} ka pang reward na kailangang i-claim. Kumpletuhin ang mga task para makuha ito!',
    },
    newbie_task_done: {
      title: 'Nakumpleto ang task',
      body: 'Nakumpleto ang task: "{{taskName}}"! Handa nang i-claim ang {{rewardAmount}} reward.',
    },
    newbie_reward_claimed: {
      title: 'Na-kredito ang newbie reward',
      body: 'Na-kredito ang newbie reward: naidagdag na ang {{rewardAmount}} sa iyong bonus balance.',
    },
    newbie_expiring: {
      title: 'Malapit nang mag-expire ang Newbie Program',
      body: 'Magtatapos ang Newbie Program mo sa {{daysLeft}} araw. Mag-eexpire ang {{remainAmount}} na hindi pa na-claim — i-claim na!',
    },
    challenge_intro: {
      title: 'Na-unlock ang Advanced Challenge',
      body: 'Nakumpleto ang Newbie Program! Bukas na ang "Trading Challenge": 28 task lingguhan/buwanan sa trade, deposito at profit goals — hanggang {{monthlyPool}} USD kada buwan. Simulan na!',
    },
    challenge_task_done: {
      title: 'Nakumpleto ang challenge task',
      body: 'Trading Challenge: nakamit ang "{{taskName}}"! Handa nang i-claim ang {{rewardAmount}} reward. Paalala: mag-eexpire ang hindi na-claim sa katapusan ng period — i-claim agad!',
    },
    challenge_reward_claimed: {
      title: 'Na-kredito ang challenge reward',
      body: 'Na-kredito ang challenge reward na {{rewardAmount}} sa iyong bonus account (papasok sa pending-unlock, awtomatikong mag-unlock kapag umabot sa kwalipikadong balanse; hindi mawi-withdraw ang bonus).',
    },
    challenge_week_remainder: {
      title: 'Naghihintay ang weekly challenge reward',
      body: 'Lingguhang ulat ng Trading Challenge: may {{remainAmount}} pang reward na makakamit ngayong linggo. Mag-eexpire ang hindi na-claim pagkatapos ng Linggo 24:00 (UTC+8) — tapusin na ang mga natitirang task!',
    },
    challenge_month_remainder: {
      title: 'Naghihintay ang monthly challenge reward',
      body: 'Buwanang ulat ng Trading Challenge: may {{remainAmount}} pang reward na makakamit ngayong buwan. Mag-eexpire ang hindi na-claim sa katapusan ng buwan — magpatuloy!',
    },
    challenge_period_reset: {
      title: 'Nagsimula ang bagong challenge period',
      body: 'Nagsimula na ang bagong period ng Trading Challenge! Na-refresh ang lingguhan/buwanang task — may mga bagong reward na naghihintay sa iyo. Tingnan na!',
    },
    invite_friend_demo_trade: {
      title: 'Aktibidad ng kaibigan',
      body: 'Nakumpletuhin ng kaibigan mong {{friendNickname}} ang isang demo trade — isang hakbang na lang papunta sa invite rewards!',
    },
    invite_friend_deposit: {
      title: 'Nagdeposito ang kaibigan',
      body: 'Magandang balita! Nagdeposito na ang kaibigan mong {{friendNickname}} sa unang pagkakataon. Tingnan ang invite rewards ngayon.',
    },
    invite_friend_real_trade: {
      title: 'Real trade ng kaibigan',
      body: 'Nag-trade nang real ang kaibigan mong {{friendNickname}} ngayong linggo. Patuloy na dadagdag ang rebate kada linggo.',
    },
    invite_reward_claimable: {
      title: 'Handa na ang invite reward',
      body: 'Handa na ang invite reward: umabot ang {{friendNickname}} sa bagong tier. Naghihintay sa iyo ang {{rewardAmount}}!',
    },
    invite_reward_claimed: {
      title: 'Na-kredito ang invite reward',
      body: 'Na-kredito ang invite reward: naidagdag ang {{rewardAmount}} (tier L{{level}}) sa iyong account balance (cash, magagamit sa trading o withdrawal).',
    },
    rebate_paid: {
      title: 'Na-kredito ang rebate',
      body: 'Na-kredito ang rebate: naidagdag ang {{rebateAmount}} (mula sa {{validOrders}} valid trades ngayong linggo) sa iyong account.',
    },
    rebate_reversed: {
      title: 'Pag-adjust ng rebate',
      body: 'Abiso sa pag-adjust: na-reverse ang rebate na {{rebateAmount}} para sa {{period}}. Tingnan ang rebate page para sa detalye.',
    },
    rebate_rejected: {
      title: 'Hindi naaprubahan ang rebate',
      body: 'Hindi naaprubahan ang rebate ngayong linggo: {{reason}}. Makipag-ugnayan sa suporta kung may tanong.',
    },
    checkin_month_started: {
      title: 'Nagsimula ang check-in challenge',
      body: 'Nagsimula na ang {{month}} trading check-in challenge! Mag-trade para makapag-check in at makakuha ng hanggang {{rewardAmount}}.',
    },
    checkin_weekly_reminder: {
      title: 'Paalala sa check-in',
      body: 'Paalala sa check-in: {{checkedCount}} araw na ang check-in mo ngayong buwan. Magpatuloy sa pag-trade para makakuha ng reward!',
    },
    checkin_daily_reminder: {
      title: 'Wala pang check-in ngayong araw',
      body: 'Wala ka pang check-in ngayon: kumpletuhin ang 1 trade para makapag-check in. Ituloy ang streak!',
    },
    checkin_success: {
      title: 'Nakapag-check in',
      body: 'Nakapag-check in! {{checkedCount}} araw ngayong buwan — magpatuloy para ma-unlock ang tier rewards.',
    },
    checkin_reward_claimed: {
      title: 'Na-kredito ang check-in reward',
      body: 'Na-kredito ang check-in reward: naidagdag ang {{tierName}} ({{rewardAmount}}) sa iyong bonus balance.',
    },
    kyc_identity_approved: {
      title: 'Na-verify ang identity',
      body: 'Naaprubahan ang identity verification! Bukas na ang lahat ng full trading features — simulan nang mag-trade.',
    },
    kyc_identity_rejected: {
      title: 'Nabigo ang identity verification',
      body: 'Nabigo ang identity verification: {{reason}}. Ayusin at i-submit muli.',
    },
    kyc_address_approved: {
      title: 'Na-verify ang address',
      body: 'Naaprubahan ang address verification. Available na sa iyo ang withdrawal.',
    },
    kyc_address_rejected: {
      title: 'Nabigo ang address verification',
      body: 'Nabigo ang address verification: {{reason}}. Ayusin at i-submit muli.',
    },
    product_new_listed: {
      title: 'Bagong instrumento',
      body: 'Bagong instrumento: bukas na para sa trading ang {{symbolName}} ({{symbol}})!',
    },
  },
  es: {
    register_welcome: {
      title: 'Bienvenido a JPM Trading',
      body: '¡Completa el Programa para Novatos y recibe hasta {{bonusAmount}}! ¡Empieza ahora!',
    },
    password_changed: {
      title: 'Contraseña cambiada',
      body: 'Tu contraseña de acceso ha sido cambiada. Si no fuiste tú, contacta con soporte de inmediato.',
    },
    deposit_approved: {
      title: 'Depósito acreditado',
      body: 'Depósito acreditado: {{amount}} se ha añadido a tu cuenta real. ¡Empieza a operar ahora!',
    },
    deposit_rejected: {
      title: 'Depósito no aprobado',
      body: 'Tu depósito no fue aprobado: {{reason}}. Contacta con soporte si tienes dudas.',
    },
    withdraw_paid: {
      title: 'Retiro pagado',
      body: 'Retiro pagado: {{amount}} se ha enviado a tu cuenta de pago.',
    },
    withdraw_rejected: {
      title: 'Retiro no aprobado',
      body: 'Tu retiro no fue aprobado: {{reason}}. Los fondos se han devuelto a tu saldo.',
    },
    trade_opened: {
      title: 'Orden realizada',
      body: 'Orden realizada: {{direction}} {{symbol}}, inversión {{amount}}, se liquida en {{duration}}.',
    },
    trade_settled_win: {
      title: 'Beneficio de la operación',
      body: '¡Enhorabuena! Tu orden de {{symbol}} se liquidó con un beneficio de {{pnl}}, abonado a tu saldo.',
    },
    trade_settled_lose: {
      title: 'Orden liquidada',
      body: 'Tu orden de {{symbol}} se liquidó con {{pnl}}. El mercado siempre ofrece nuevas oportunidades.',
    },
    trade_first_real: {
      title: 'Primera operación real completada',
      body: '¡Has completado tu primera operación real! Sigue operando para desbloquear más recompensas.',
    },
    newbie_weekly_remainder: {
      title: 'Recompensas para novatos pendientes',
      body: 'Recordatorio del Programa para Novatos: aún tienes {{remainAmount}} en recompensas por reclamar. ¡Completa las tareas para conseguirlas!',
    },
    newbie_task_done: {
      title: 'Tarea completada',
      body: '¡Tarea completada: "{{taskName}}"! La recompensa de {{rewardAmount}} está lista para reclamar.',
    },
    newbie_reward_claimed: {
      title: 'Recompensa para novatos acreditada',
      body: 'Recompensa para novatos acreditada: {{rewardAmount}} se ha añadido a tu saldo de bonos.',
    },
    newbie_expiring: {
      title: 'El Programa para Novatos caduca pronto',
      body: 'Tu Programa para Novatos termina en {{daysLeft}} días. Las recompensas de {{remainAmount}} no reclamadas caducarán. ¡Reclámalas ya!',
    },
    challenge_intro: {
      title: 'Desafío Avanzado desbloqueado',
      body: '¡Programa para Novatos completado! El "Desafío de Trading" ya está desbloqueado: 28 tareas semanales/mensuales de trading, depósitos y objetivos de beneficio, hasta {{monthlyPool}} USD al mes. ¡Empieza ahora!',
    },
    challenge_task_done: {
      title: 'Tarea del desafío completada',
      body: 'Desafío de Trading: ¡"{{taskName}}" conseguido! La recompensa de {{rewardAmount}} está lista para reclamar. Nota: las recompensas no reclamadas caducan al final del periodo. ¡Reclámalas pronto!',
    },
    challenge_reward_claimed: {
      title: 'Recompensa del desafío acreditada',
      body: 'La recompensa del desafío de {{rewardAmount}} se ha abonado a tu cuenta de bonos (queda pendiente de desbloqueo, se desbloquea automáticamente cuando el saldo retirable cumple los requisitos; el bono no es retirable).',
    },
    challenge_week_remainder: {
      title: 'Recompensas semanales del desafío pendientes',
      body: 'Informe semanal del Desafío de Trading: aún puedes conseguir {{remainAmount}} en recompensas esta semana. Las no reclamadas caducan después del domingo a las 24:00 (UTC+8). ¡Termina las tareas pendientes!',
    },
    challenge_month_remainder: {
      title: 'Recompensas mensuales del desafío pendientes',
      body: 'Informe mensual del Desafío de Trading: aún puedes conseguir {{remainAmount}} en recompensas este mes. Las no reclamadas caducan al final del mes. ¡Sigue así!',
    },
    challenge_period_reset: {
      title: 'Nuevo periodo del desafío iniciado',
      body: '¡Ha comenzado un nuevo periodo del Desafío de Trading! Las tareas semanales/mensuales se han actualizado: nuevas recompensas te esperan. ¡Échales un vistazo!',
    },
    invite_friend_demo_trade: {
      title: 'Actividad de tu amigo',
      body: 'Tu amigo {{friendNickname}} ha completado una operación demo: ¡un paso más hacia las recompensas por invitación!',
    },
    invite_friend_deposit: {
      title: 'Tu amigo ha depositado',
      body: '¡Buenas noticias! Tu amigo {{friendNickname}} ha realizado su primer depósito. Consulta las recompensas por invitación.',
    },
    invite_friend_real_trade: {
      title: 'Operación real de tu amigo',
      body: 'Tu amigo {{friendNickname}} ha realizado una operación real esta semana. Las comisiones siguen acumulándose semanalmente.',
    },
    invite_reward_claimable: {
      title: 'Recompensa por invitación lista',
      body: 'Recompensa por invitación lista: {{friendNickname}} ha alcanzado un nuevo nivel. ¡{{rewardAmount}} te espera!',
    },
    invite_reward_claimed: {
      title: 'Recompensa por invitación acreditada',
      body: 'Recompensa por invitación acreditada: {{rewardAmount}} (nivel L{{level}}) añadida al saldo de tu cuenta (efectivo, disponible para operar o retirar).',
    },
    rebate_paid: {
      title: 'Comisión acreditada',
      body: 'Comisión acreditada: {{rebateAmount}} (de {{validOrders}} operaciones válidas esta semana) se ha añadido a tu cuenta.',
    },
    rebate_reversed: {
      title: 'Ajuste de comisión',
      body: 'Aviso de ajuste: la comisión de {{rebateAmount}} de {{period}} ha sido revertida. Consulta la página de comisiones para más detalles.',
    },
    rebate_rejected: {
      title: 'Comisión no aprobada',
      body: 'La comisión de esta semana no fue aprobada: {{reason}}. Contacta con soporte si tienes dudas.',
    },
    checkin_month_started: {
      title: 'Desafío de check-in iniciado',
      body: '¡Ha comenzado el desafío de check-in de trading de {{month}}! Opera para hacer check-in y gana hasta {{rewardAmount}}.',
    },
    checkin_weekly_reminder: {
      title: 'Recordatorio de check-in',
      body: 'Recordatorio de check-in: {{checkedCount}} días registrados este mes. ¡Sigue operando para ganar recompensas!',
    },
    checkin_daily_reminder: {
      title: 'Sin check-in hoy',
      body: 'Aún no has hecho check-in hoy: completa 1 operación para registrarte. ¡No rompas la racha!',
    },
    checkin_success: {
      title: 'Check-in realizado',
      body: '¡Check-in realizado! {{checkedCount}} días este mes. Sigue así para desbloquear recompensas por niveles.',
    },
    checkin_reward_claimed: {
      title: 'Recompensa de check-in acreditada',
      body: 'Recompensa de check-in acreditada: {{tierName}} ({{rewardAmount}}) añadida a tu saldo de bonos.',
    },
    kyc_identity_approved: {
      title: 'Identidad verificada',
      body: '¡Verificación de identidad aprobada! Todas las funciones de trading están desbloqueadas. Empieza a operar ahora.',
    },
    kyc_identity_rejected: {
      title: 'Verificación de identidad fallida',
      body: 'Verificación de identidad fallida: {{reason}}. Corrige los datos y vuelve a enviarla.',
    },
    kyc_address_approved: {
      title: 'Dirección verificada',
      body: 'Verificación de dirección aprobada. Ya puedes retirar fondos.',
    },
    kyc_address_rejected: {
      title: 'Verificación de dirección fallida',
      body: 'Verificación de dirección fallida: {{reason}}. Corrige los datos y vuelve a enviarla.',
    },
    product_new_listed: {
      title: 'Nuevo instrumento disponible',
      body: 'Nuevo instrumento disponible: ¡{{symbolName}} ({{symbol}}) ya está abierto para operar!',
    },
  },
  pt: {
    register_welcome: {
      title: 'Bem-vindo à JPM Trading',
      body: 'Complete o Programa para Novatos e receba até {{bonusAmount}}. Comece agora!',
    },
    password_changed: {
      title: 'Senha alterada',
      body: 'Sua senha de acesso foi alterada. Se não foi você, entre em contato com o suporte imediatamente.',
    },
    deposit_approved: {
      title: 'Depósito creditado',
      body: 'Depósito creditado: {{amount}} foi adicionado à sua conta real. Comece a operar agora!',
    },
    deposit_rejected: {
      title: 'Depósito não aprovado',
      body: 'Seu depósito não foi aprovado: {{reason}}. Fale com o suporte se tiver dúvidas.',
    },
    withdraw_paid: {
      title: 'Saque pago',
      body: 'Saque pago: {{amount}} foi enviado para sua conta de recebimento.',
    },
    withdraw_rejected: {
      title: 'Saque não aprovado',
      body: 'Seu saque não foi aprovado: {{reason}}. Os fundos foram devolvidos ao seu saldo.',
    },
    trade_opened: {
      title: 'Ordem realizada',
      body: 'Ordem realizada: {{direction}} {{symbol}}, investimento {{amount}}, liquidação em {{duration}}.',
    },
    trade_settled_win: {
      title: 'Lucro na operação',
      body: 'Parabéns! Sua ordem de {{symbol}} foi liquidada com lucro de {{pnl}}, creditado ao seu saldo.',
    },
    trade_settled_lose: {
      title: 'Ordem liquidada',
      body: 'Sua ordem de {{symbol}} foi liquidada com {{pnl}}. O mercado sempre oferece novas oportunidades.',
    },
    trade_first_real: {
      title: 'Primeira operação real concluída',
      body: 'Você concluiu sua primeira operação real! Continue operando para desbloquear mais recompensas.',
    },
    newbie_weekly_remainder: {
      title: 'Recompensas para novatos pendentes',
      body: 'Lembrete do Programa para Novatos: você ainda tem {{remainAmount}} em recompensas para resgatar. Complete as tarefas para recebê-las!',
    },
    newbie_task_done: {
      title: 'Tarefa concluída',
      body: 'Tarefa concluída: "{{taskName}}"! A recompensa de {{rewardAmount}} está pronta para resgatar.',
    },
    newbie_reward_claimed: {
      title: 'Recompensa para novatos creditada',
      body: 'Recompensa para novatos creditada: {{rewardAmount}} foi adicionado ao seu saldo de bônus.',
    },
    newbie_expiring: {
      title: 'O Programa para Novatos vai expirar',
      body: 'Seu Programa para Novatos termina em {{daysLeft}} dias. As recompensas de {{remainAmount}} não resgatadas vão expirar. Resgate já!',
    },
    challenge_intro: {
      title: 'Desafio Avançado desbloqueado',
      body: 'Programa para Novatos concluído! O "Desafio de Trading" está desbloqueado: 28 tarefas semanais/mensais de operações, depósitos e metas de lucro, até {{monthlyPool}} USD por mês. Comece agora!',
    },
    challenge_task_done: {
      title: 'Tarefa do desafio concluída',
      body: 'Desafio de Trading: "{{taskName}}" alcançado! A recompensa de {{rewardAmount}} está pronta para resgatar. Atenção: recompensas não resgatadas expiram no fim do período — resgate logo!',
    },
    challenge_reward_claimed: {
      title: 'Recompensa do desafio creditada',
      body: 'A recompensa do desafio de {{rewardAmount}} foi creditada na sua conta de bônus (fica pendente de desbloqueio, desbloqueada automaticamente quando o saldo sacável atinge o requisito; o bônus não é sacável).',
    },
    challenge_week_remainder: {
      title: 'Recompensas semanais do desafio pendentes',
      body: 'Relatório semanal do Desafio de Trading: ainda é possível alcançar {{remainAmount}} em recompensas esta semana. As não resgatadas expiram após domingo, 24:00 (UTC+8). Conclua as tarefas restantes!',
    },
    challenge_month_remainder: {
      title: 'Recompensas mensais do desafio pendentes',
      body: 'Relatório mensal do Desafio de Trading: ainda é possível alcançar {{remainAmount}} em recompensas este mês. As não resgatadas expiram no fim do mês. Continue!',
    },
    challenge_period_reset: {
      title: 'Novo período do desafio iniciado',
      body: 'Um novo período do Desafio de Trading começou! As tarefas semanais/mensais foram atualizadas — novas recompensas esperam por você. Confira agora!',
    },
    invite_friend_demo_trade: {
      title: 'Atividade do seu amigo',
      body: 'Seu amigo {{friendNickname}} concluiu uma operação demo — um passo mais perto das recompensas por convite!',
    },
    invite_friend_deposit: {
      title: 'Seu amigo fez um depósito',
      body: 'Boas notícias! Seu amigo {{friendNickname}} fez o primeiro depósito. Confira as recompensas por convite agora.',
    },
    invite_friend_real_trade: {
      title: 'Operação real do seu amigo',
      body: 'Seu amigo {{friendNickname}} fez uma operação real esta semana. Os rebates continuam acumulando semanalmente.',
    },
    invite_reward_claimable: {
      title: 'Recompensa por convite disponível',
      body: 'Recompensa por convite disponível: {{friendNickname}} alcançou um novo nível. {{rewardAmount}} espera por você!',
    },
    invite_reward_claimed: {
      title: 'Recompensa por convite creditada',
      body: 'Recompensa por convite creditada: {{rewardAmount}} (nível L{{level}}) adicionada ao saldo da sua conta (em dinheiro, disponível para operar ou sacar).',
    },
    rebate_paid: {
      title: 'Rebate creditado',
      body: 'Rebate creditado: {{rebateAmount}} (de {{validOrders}} operações válidas esta semana) foi adicionado à sua conta.',
    },
    rebate_reversed: {
      title: 'Ajuste de rebate',
      body: 'Aviso de ajuste: o rebate de {{rebateAmount}} de {{period}} foi revertido. Veja a página de rebates para detalhes.',
    },
    rebate_rejected: {
      title: 'Rebate não aprovado',
      body: 'O rebate desta semana não foi aprovado: {{reason}}. Fale com o suporte se tiver dúvidas.',
    },
    checkin_month_started: {
      title: 'Desafio de check-in iniciado',
      body: 'O desafio de check-in de trading de {{month}} começou! Opere para fazer check-in e ganhe até {{rewardAmount}}.',
    },
    checkin_weekly_reminder: {
      title: 'Lembrete de check-in',
      body: 'Lembrete de check-in: {{checkedCount}} dias registrados este mês. Continue operando para ganhar recompensas!',
    },
    checkin_daily_reminder: {
      title: 'Sem check-in hoje',
      body: 'Você ainda não fez check-in hoje: conclua 1 operação para registrar. Não quebre a sequência!',
    },
    checkin_success: {
      title: 'Check-in realizado',
      body: 'Check-in realizado! {{checkedCount}} dias este mês — continue para desbloquear recompensas por nível.',
    },
    checkin_reward_claimed: {
      title: 'Recompensa de check-in creditada',
      body: 'Recompensa de check-in creditada: {{tierName}} ({{rewardAmount}}) adicionada ao seu saldo de bônus.',
    },
    kyc_identity_approved: {
      title: 'Identidade verificada',
      body: 'Verificação de identidade aprovada! Todos os recursos de trading estão liberados. Comece a operar agora.',
    },
    kyc_identity_rejected: {
      title: 'Falha na verificação de identidade',
      body: 'Falha na verificação de identidade: {{reason}}. Corrija e envie novamente.',
    },
    kyc_address_approved: {
      title: 'Endereço verificado',
      body: 'Verificação de endereço aprovada. O saque já está disponível para você.',
    },
    kyc_address_rejected: {
      title: 'Falha na verificação de endereço',
      body: 'Falha na verificação de endereço: {{reason}}. Corrija e envie novamente.',
    },
    product_new_listed: {
      title: 'Novo instrumento listado',
      body: 'Novo instrumento listado: {{symbolName}} ({{symbol}}) já está disponível para operar!',
    },
  },
  tr: {
    register_welcome: {
      title: 'JPM Trading\'e hoş geldiniz',
      body: 'Yeni Başlayan Programı\'nı tamamlayın, {{bonusAmount}} değerine kadar ödül kazanın. Hemen başlayın!',
    },
    password_changed: {
      title: 'Şifre değiştirildi',
      body: 'Giriş şifreniz değiştirildi. Bu işlemi siz yapmadıysanız lütfen hemen destek ekibiyle iletişime geçin.',
    },
    deposit_approved: {
      title: 'Para yatırma hesaba geçti',
      body: 'Para yatırma hesaba geçti: {{amount}} gerçek hesabınıza eklendi. Hemen işlem yapmaya başlayın!',
    },
    deposit_rejected: {
      title: 'Para yatırma onaylanmadı',
      body: 'Para yatırma talebiniz onaylanmadı: {{reason}}. Sorularınız için destek ekibiyle iletişime geçin.',
    },
    withdraw_paid: {
      title: 'Para çekme ödendi',
      body: 'Para çekme ödendi: {{amount}} ödeme hesabınıza gönderildi.',
    },
    withdraw_rejected: {
      title: 'Para çekme onaylanmadı',
      body: 'Para çekme talebiniz onaylanmadı: {{reason}}. Tutar bakiyenize iade edildi.',
    },
    trade_opened: {
      title: 'Emir oluşturuldu',
      body: 'Emir oluşturuldu: {{direction}} {{symbol}}, yatırım {{amount}}, {{duration}} içinde sonuçlanacak.',
    },
    trade_settled_win: {
      title: 'İşlem kârı',
      body: 'Tebrikler! {{symbol}} emriniz {{pnl}} kârla sonuçlandı ve bakiyenize eklendi.',
    },
    trade_settled_lose: {
      title: 'Emir sonuçlandı',
      body: '{{symbol}} emriniz {{pnl}} ile sonuçlandı. Piyasa her zaman yeni fırsatlar sunar.',
    },
    trade_first_real: {
      title: 'İlk gerçek işlem tamamlandı',
      body: 'İlk gerçek işleminizi tamamladınız! Daha fazla ödül açmak için işlem yapmaya devam edin.',
    },
    newbie_weekly_remainder: {
      title: 'Yeni başlayan ödülleri bekliyor',
      body: 'Yeni Başlayan Programı hatırlatması: talep edebileceğiniz {{remainAmount}} ödülünüz var. Görevleri tamamlayarak kazanın!',
    },
    newbie_task_done: {
      title: 'Görev tamamlandı',
      body: 'Görev tamamlandı: "{{taskName}}"! {{rewardAmount}} ödül talep edilmeye hazır.',
    },
    newbie_reward_claimed: {
      title: 'Yeni başlayan ödülü hesaba geçti',
      body: 'Yeni başlayan ödülü hesaba geçti: {{rewardAmount}} bonus bakiyenize eklendi.',
    },
    newbie_expiring: {
      title: 'Yeni Başlayan Programı sona eriyor',
      body: 'Yeni Başlayan Programınız {{daysLeft}} gün içinde sona eriyor. Talep edilmeyen {{remainAmount}} ödül süresi dolacak — hemen talep edin!',
    },
    challenge_intro: {
      title: 'İleri Düzey Mücadele açıldı',
      body: 'Yeni Başlayan Programı tamamlandı! "İşlem Mücadelesi" açıldı: işlem, para yatırma ve kâr hedeflerinden oluşan 28 haftalık/aylık görev, ayda {{monthlyPool}} USD\'ye kadar ödül. Hemen başlayın!',
    },
    challenge_task_done: {
      title: 'Mücadele görevi tamamlandı',
      body: 'İşlem Mücadelesi: "{{taskName}}" tamamlandı! {{rewardAmount}} ödül talep edilmeye hazır. Not: talep edilmeyen ödüller dönem sonunda sona erer — hemen talep edin!',
    },
    challenge_reward_claimed: {
      title: 'Mücadele ödülü hesaba geçti',
      body: '{{rewardAmount}} mücadele ödülü bonus hesabınıza eklendi (kilidi açılmayı bekleyen bakiyeye girer, çekilebilir bakiye koşulu sağlandığında otomatik açılır; bonus çekilemez).',
    },
    challenge_week_remainder: {
      title: 'Haftalık mücadele ödülleri bekliyor',
      body: 'İşlem Mücadelesi haftalık raporu: bu hafta hâlâ {{remainAmount}} ödül kazanabilirsiniz. Talep edilmeyen ödüller Pazar 24:00 (UTC+8) sonrasında sona erer — kalan görevleri hemen tamamlayın!',
    },
    challenge_month_remainder: {
      title: 'Aylık mücadele ödülleri bekliyor',
      body: 'İşlem Mücadelesi aylık raporu: bu ay hâlâ {{remainAmount}} ödül kazanabilirsiniz. Talep edilmeyen ödüller ay sonunda sona erer — devam edin!',
    },
    challenge_period_reset: {
      title: 'Yeni mücadele dönemi başladı',
      body: 'İşlem Mücadelesi\'nde yeni dönem başladı! Haftalık/aylık görevler yenilendi — yeni ödüller sizi bekliyor. Hemen inceleyin!',
    },
    invite_friend_demo_trade: {
      title: 'Arkadaş hareketi',
      body: 'Davet ettiğiniz {{friendNickname}} demo işlem tamamladı — davet ödüllerine bir adım daha yakınsınız!',
    },
    invite_friend_deposit: {
      title: 'Arkadaşınız para yatırdı',
      body: 'Güzel haber! Arkadaşınız {{friendNickname}} ilk para yatırmasını yaptı. Davet ödüllerine hemen göz atın.',
    },
    invite_friend_real_trade: {
      title: 'Arkadaşınızın gerçek işlemi',
      body: 'Arkadaşınız {{friendNickname}} bu hafta gerçek bir işlem yaptı. İşlem iadeleri her hafta birikmeye devam ediyor.',
    },
    invite_reward_claimable: {
      title: 'Davet ödülü hazır',
      body: 'Davet ödülü hazır: {{friendNickname}} yeni bir seviyeye ulaştı. {{rewardAmount}} sizi bekliyor!',
    },
    invite_reward_claimed: {
      title: 'Davet ödülü hesaba geçti',
      body: 'Davet ödülü hesaba geçti: {{rewardAmount}} (L{{level}} seviyesi) hesap bakiyenize yatırıldı (nakit, işlem veya çekim için kullanılabilir).',
    },
    rebate_paid: {
      title: 'İşlem iadesi hesaba geçti',
      body: 'İşlem iadesi hesaba geçti: {{rebateAmount}} (bu haftaki {{validOrders}} geçerli işlemden) hesabınıza eklendi.',
    },
    rebate_reversed: {
      title: 'İade düzeltmesi',
      body: 'Düzeltme bildirimi: {{period}} dönemi {{rebateAmount}} tutarındaki iade geri alındı. Ayrıntılar için iade sayfasına bakın.',
    },
    rebate_rejected: {
      title: 'İade onaylanmadı',
      body: 'Bu haftaki iade onaylanmadı: {{reason}}. Sorularınız için destek ekibiyle iletişime geçin.',
    },
    checkin_month_started: {
      title: 'Check-in mücadelesi başladı',
      body: '{{month}}. ay işlem check-in mücadelesi başladı! İşlem yaparak check-in yapın, {{rewardAmount}} değerine kadar kazanın.',
    },
    checkin_weekly_reminder: {
      title: 'Check-in hatırlatması',
      body: 'Check-in hatırlatması: bu ay {{checkedCount}} gün check-in yaptınız. Ödül kazanmak için işleme devam edin!',
    },
    checkin_daily_reminder: {
      title: 'Bugün henüz check-in yok',
      body: 'Bugün henüz check-in yapmadınız: check-in için 1 işlem tamamlayın. Seriyi bozmayın!',
    },
    checkin_success: {
      title: 'Check-in yapıldı',
      body: 'Check-in yapıldı! Bu ay {{checkedCount}} gün — seviye ödüllerini açmak için devam edin.',
    },
    checkin_reward_claimed: {
      title: 'Check-in ödülü hesaba geçti',
      body: 'Check-in ödülü hesaba geçti: {{tierName}} ({{rewardAmount}}) bonus bakiyenize eklendi.',
    },
    kyc_identity_approved: {
      title: 'Kimlik doğrulandı',
      body: 'Kimlik doğrulaması onaylandı! Tüm işlem özellikleri açıldı — hemen işlem yapmaya başlayın.',
    },
    kyc_identity_rejected: {
      title: 'Kimlik doğrulaması başarısız',
      body: 'Kimlik doğrulaması başarısız: {{reason}}. Lütfen düzeltip yeniden gönderin.',
    },
    kyc_address_approved: {
      title: 'Adres doğrulandı',
      body: 'Adres doğrulaması onaylandı. Para çekme artık sizin için kullanılabilir.',
    },
    kyc_address_rejected: {
      title: 'Adres doğrulaması başarısız',
      body: 'Adres doğrulaması başarısız: {{reason}}. Lütfen düzeltip yeniden gönderin.',
    },
    product_new_listed: {
      title: 'Yeni enstrüman listelendi',
      body: 'Yeni enstrüman listelendi: {{symbolName}} ({{symbol}}) artık işleme açık!',
    },
    MP_MOMENTUM_CALL: {
      title: '{{testTag}}🚀 {{product}} 1 dakikada %{{pct}} yükseldi!',
      body: 'Alıcılar tam kontrolde — sert bir hareket tespit edildi. Hemen sonraki 1 dakikalık opsiyona girerek yükselişi yakalayın!',
    },
    MP_MOMENTUM_PUT: {
      title: '{{testTag}}⚠ {{product}} 1 dakikada %{{pct}} düştü!',
      body: 'Satıcılar fiyatı sertçe bastırdı — yoğun satış baskısı tespit edildi. Hemen put opsiyonu alarak düşüşe katılın!',
    },
    MP_STREAK_BULL: {
      title: '{{testTag}}🔥 {{product}} art arda {{n}} yeşil mum! Trend çok güçlü',
      body: 'Tek yönlü bir yükseliş trendi oluşuyor — momentumun devam etmesi muhtemel. Call opsiyonla trende katılıp kazanç sağlayın.',
    },
    MP_STREAK_BEAR: {
      title: '{{testTag}}📉 {{product}} art arda {{n}} kırmızı mum! Satıcılar baskın',
      body: 'Satıcılar fiyatı eziyor ve henüz dip sinyali yok. Hemen bir put opsiyon hazırlayın.',
    },
    MP_FALSE_BREAK_UP: {
      title: '{{testTag}}🎯 Boğa tuzağı! {{product}} kırılımı reddedildi',
      body: 'Fiyat {{price}} seviyesine dokundu ve hemen geri püskürtüldü — yukarıda çok güçlü direnç var. Dönüş teyit edildi; hemen put opsiyon alın!',
    },
    MP_FALSE_BREAK_DOWN: {
      title: '{{testTag}}🔄 {{product}} aşağı kırılım başarısız — hızlı toparlanma!',
      body: 'Alttaki destek çok sağlam ve satış dalgası reddedildi. Tepkiyi yakalamak için hemen call opsiyon alın!',
    },
    MP_SPREAD: {
      title: '{{testTag}}🚨 {{product}} likidite kuruyor — spread anormal geniş!',
      body: 'Alış-satış makası aniden açıldı. Büyük bir volatilite yaklaşıyor olabilir — emir defterini yakından izleyin ve hazırlanın.',
    },
  },
  ru: {
    register_welcome: {
      title: 'Добро пожаловать в JPM Trading',
      body: 'Пройдите программу для новичков и получите до {{bonusAmount}}. Начните сейчас!',
    },
    password_changed: {
      title: 'Пароль изменён',
      body: 'Пароль для входа изменён. Если это сделали не вы, немедленно обратитесь в поддержку.',
    },
    deposit_approved: {
      title: 'Депозит зачислен',
      body: 'Депозит зачислен: {{amount}} добавлено на ваш реальный счёт. Начните торговать!',
    },
    deposit_rejected: {
      title: 'Депозит не одобрен',
      body: 'Ваш депозит не одобрен: {{reason}}. Свяжитесь с поддержкой при возникновении вопросов.',
    },
    withdraw_paid: {
      title: 'Вывод выплачен',
      body: 'Вывод выплачен: {{amount}} отправлено на ваш платёжный счёт.',
    },
    withdraw_rejected: {
      title: 'Вывод не одобрен',
      body: 'Ваш вывод не одобрен: {{reason}}. Средства возвращены на баланс.',
    },
    trade_opened: {
      title: 'Ордер открыт',
      body: 'Ордер открыт: {{direction}} {{symbol}}, инвестировано {{amount}}, расчёт через {{duration}}.',
    },
    trade_settled_win: {
      title: 'Прибыль по сделке',
      body: 'Поздравляем! Ордер {{symbol}} закрыт с прибылью {{pnl}}, зачисленной на ваш баланс.',
    },
    trade_settled_lose: {
      title: 'Ордер закрыт',
      body: 'Ордер {{symbol}} закрыт с результатом {{pnl}}. Рынок всегда даёт новые возможности.',
    },
    trade_first_real: {
      title: 'Первая реальная сделка',
      body: 'Вы совершили первую реальную сделку! Продолжайте торговать, чтобы открыть больше наград.',
    },
    newbie_weekly_remainder: {
      title: 'Награды новичка ждут',
      body: 'Напоминание программы для новичков: у вас осталось {{remainAmount}} наград. Выполните задания, чтобы получить их!',
    },
    newbie_task_done: {
      title: 'Задание выполнено',
      body: 'Задание выполнено: «{{taskName}}»! Награда {{rewardAmount}} готова к получению.',
    },
    newbie_reward_claimed: {
      title: 'Награда новичка зачислена',
      body: 'Награда новичка зачислена: {{rewardAmount}} добавлено на ваш бонусный баланс.',
    },
    newbie_expiring: {
      title: 'Программа для новичков истекает',
      body: 'Ваша программа для новичков завершится через {{daysLeft}} дн. Неполученные награды {{remainAmount}} сгорят. Получите их сейчас!',
    },
    challenge_intro: {
      title: 'Продвинутый челлендж открыт',
      body: 'Программа для новичков завершена! «Торговый челлендж» открыт: 28 еженедельных/ежемесячных заданий по сделкам, депозитам и целям по прибыли — до {{monthlyPool}} USD в месяц. Начните сейчас!',
    },
    challenge_task_done: {
      title: 'Задание челленджа выполнено',
      body: 'Торговый челлендж: «{{taskName}}» достигнуто! Награда {{rewardAmount}} готова к получению. Внимание: неполученные награды сгорают по окончании периода — получите их скорее!',
    },
    challenge_reward_claimed: {
      title: 'Награда челленджа зачислена',
      body: 'Награда челленджа {{rewardAmount}} зачислена на ваш бонусный счёт (переходит в ожидание разблокировки, разблокируется автоматически при достижении условия по доступному к выводу балансу; бонус нельзя вывести).',
    },
    challenge_week_remainder: {
      title: 'Недельные награды челленджа ждут',
      body: 'Недельный отчёт торгового челленджа: на этой неделе можно получить ещё {{remainAmount}}. Неполученные награды сгорят после воскресенья, 24:00 (UTC+8). Завершите оставшиеся задания!',
    },
    challenge_month_remainder: {
      title: 'Месячные награды челленджа ждут',
      body: 'Месячный отчёт торгового челленджа: в этом месяце можно получить ещё {{remainAmount}}. Неполученные награды сгорят в конце месяца. Продолжайте!',
    },
    challenge_period_reset: {
      title: 'Новый период челленджа начался',
      body: 'Начался новый период торгового челленджа! Еженедельные/ежемесячные задания обновлены — вас ждут новые награды. Посмотрите сейчас!',
    },
    invite_friend_demo_trade: {
      title: 'Активность друга',
      body: 'Ваш друг {{friendNickname}} совершил демо-сделку — вы на шаг ближе к наградам за приглашения!',
    },
    invite_friend_deposit: {
      title: 'Друг внёс депозит',
      body: 'Хорошие новости! Ваш друг {{friendNickname}} сделал первый депозит. Проверьте награды за приглашения.',
    },
    invite_friend_real_trade: {
      title: 'Реальная сделка друга',
      body: 'Ваш друг {{friendNickname}} совершил реальную сделку на этой неделе. Ребейт продолжает накапливаться еженедельно.',
    },
    invite_reward_claimable: {
      title: 'Награда за приглашение доступна',
      body: 'Награда за приглашение доступна: {{friendNickname}} достиг нового уровня. Вас ждёт {{rewardAmount}}!',
    },
    invite_reward_claimed: {
      title: 'Награда за приглашение зачислена',
      body: 'Награда за приглашение зачислена: {{rewardAmount}} (уровень L{{level}}) на баланс вашего счёта (наличные, доступны для торговли или вывода).',
    },
    rebate_paid: {
      title: 'Ребейт зачислен',
      body: 'Ребейт зачислен: {{rebateAmount}} (по {{validOrders}} действительным сделкам за неделю) добавлено на ваш счёт.',
    },
    rebate_reversed: {
      title: 'Корректировка ребейта',
      body: 'Уведомление о корректировке: ребейт {{rebateAmount}} за {{period}} отменён. Подробности на странице ребейта.',
    },
    rebate_rejected: {
      title: 'Ребейт не одобрен',
      body: 'Ребейт за эту неделю не одобрен: {{reason}}. Свяжитесь с поддержкой при возникновении вопросов.',
    },
    checkin_month_started: {
      title: 'Челлендж чек-инов начался',
      body: 'Челлендж чек-инов за {{month}} месяц начался! Торгуйте, чтобы отметить чек-ин, и получите до {{rewardAmount}}.',
    },
    checkin_weekly_reminder: {
      title: 'Напоминание о чек-ине',
      body: 'Напоминание о чек-ине: в этом месяце отмечено {{checkedCount}} дн. Продолжайте торговать, чтобы получать награды!',
    },
    checkin_daily_reminder: {
      title: 'Сегодня чек-ина ещё нет',
      body: 'Сегодня вы ещё не отметились: совершите 1 сделку для чек-ина. Не прерывайте серию!',
    },
    checkin_success: {
      title: 'Чек-ин выполнен',
      body: 'Чек-ин выполнен! {{checkedCount}} дн. в этом месяце — продолжайте, чтобы открыть награды уровней.',
    },
    checkin_reward_claimed: {
      title: 'Награда за чек-ин зачислена',
      body: 'Награда за чек-ин зачислена: {{tierName}} ({{rewardAmount}}) добавлено на ваш бонусный баланс.',
    },
    kyc_identity_approved: {
      title: 'Личность подтверждена',
      body: 'Проверка личности одобрена! Все торговые функции доступны — начните торговать сейчас.',
    },
    kyc_identity_rejected: {
      title: 'Проверка личности не пройдена',
      body: 'Проверка личности не пройдена: {{reason}}. Исправьте данные и отправьте снова.',
    },
    kyc_address_approved: {
      title: 'Адрес подтверждён',
      body: 'Проверка адреса одобрена. Вывод средств теперь доступен.',
    },
    kyc_address_rejected: {
      title: 'Проверка адреса не пройдена',
      body: 'Проверка адреса не пройдена: {{reason}}. Исправьте данные и отправьте снова.',
    },
    product_new_listed: {
      title: 'Новый инструмент добавлен',
      body: 'Новый инструмент добавлен: {{symbolName}} ({{symbol}}) теперь доступен для торговли!',
    },
    MP_MOMENTUM_CALL: {
      title: '{{testTag}}🚀 {{product}} взлетел на {{pct}}% за 1 минуту!',
      body: 'Покупатели полностью контролируют рынок — зафиксировано резкое движение. Входите в следующий минутный опцион и ловите импульс!',
    },
    MP_MOMENTUM_PUT: {
      title: '{{testTag}}⚠ {{product}} рухнул на {{pct}}% за 1 минуту!',
      body: 'Продавцы резко ударили по цене — сильное давление продаж. Купите пут-опцион прямо сейчас и поймайте падение!',
    },
    MP_STREAK_BULL: {
      title: '{{testTag}}🔥 {{product}} — {{n}} зелёных свечей подряд!',
      body: 'Формируется однонаправленный восходящий тренд, импульс, скорее всего, продолжится. Садитесь в тренд с колл-опционом и забирайте прибыль.',
    },
    MP_STREAK_BEAR: {
      title: '{{testTag}}📉 {{product}} — {{n}} красных свечей подряд! Продавцы доминируют',
      body: 'Продавцы давят на цену, сигнала разворота пока нет. Немедленно подготовьте пут-опцион.',
    },
    MP_FALSE_BREAK_UP: {
      title: '{{testTag}}🎯 Ловушка для быков! Пробой {{product}} отбит',
      body: 'Цена только коснулась {{price}} и сразу была отброшена — сверху очень сильное сопротивление. Разворот подтверждён: покупайте пут-опцион сейчас!',
    },
    MP_FALSE_BREAK_DOWN: {
      title: '{{testTag}}🔄 Пробой {{product}} вниз не удался — мгновенное восстановление!',
      body: 'Поддержка снизу очень крепкая, продажи отбиты. Купите колл-опцион, чтобы поймать отскок!',
    },
    MP_SPREAD: {
      title: '{{testTag}}🚨 {{product}}: ликвидность падает, спред аномально широк!',
      body: 'Спред между покупкой и продажей резко расширился. Вероятна высокая волатильность — следите за стаканом и будьте готовы.',
    },
  },
  hi: {
    register_welcome: {
      title: 'JPM Trading में आपका स्वागत है',
      body: 'न्यूबी प्रोग्राम पूरा करें और {{bonusAmount}} तक पुरस्कार पाएं। अभी शुरू करें!',
    },
    password_changed: {
      title: 'पासवर्ड बदला गया',
      body: 'आपका लॉगिन पासवर्ड बदल दिया गया है। अगर यह आपने नहीं किया, तो तुरंत सहायता टीम से संपर्क करें।',
    },
    deposit_approved: {
      title: 'जमा राशि जमा हो गई',
      body: 'जमा राशि जमा हो गई: {{amount}} आपके रियल खाते में जोड़ दी गई है। अभी ट्रेडिंग शुरू करें!',
    },
    deposit_rejected: {
      title: 'जमा स्वीकृत नहीं हुआ',
      body: 'आपका जमा स्वीकृत नहीं हुआ: {{reason}}। कोई सवाल हो तो सहायता टीम से संपर्क करें।',
    },
    withdraw_paid: {
      title: 'निकासी का भुगतान हो गया',
      body: 'निकासी का भुगतान हो गया: {{amount}} आपके भुगतान खाते में भेज दिया गया है।',
    },
    withdraw_rejected: {
      title: 'निकासी स्वीकृत नहीं हुई',
      body: 'आपकी निकासी स्वीकृत नहीं हुई: {{reason}}। राशि आपके बैलेंस में वापस कर दी गई है।',
    },
    trade_opened: {
      title: 'ऑर्डर सफल',
      body: 'ऑर्डर सफल: {{direction}} {{symbol}}, निवेश {{amount}}, {{duration}} में सेटल होगा।',
    },
    trade_settled_win: {
      title: 'ट्रेड लाभ',
      body: 'बधाई हो! आपका {{symbol}} ऑर्डर {{pnl}} लाभ के साथ सेटल हुआ और आपके बैलेंस में जोड़ा गया।',
    },
    trade_settled_lose: {
      title: 'ऑर्डर सेटल हो गया',
      body: 'आपका {{symbol}} ऑर्डर {{pnl}} के साथ सेटल हुआ। बाज़ार में हमेशा नए अवसर मिलते हैं।',
    },
    trade_first_real: {
      title: 'पहला रियल ट्रेड पूरा',
      body: 'आपने अपना पहला रियल ट्रेड पूरा कर लिया! और पुरस्कार अनलॉक करने के लिए ट्रेड करते रहें।',
    },
    newbie_weekly_remainder: {
      title: 'न्यूबी पुरस्कार बाकी',
      body: 'न्यूबी प्रोग्राम अनुस्मारक: आपके पास अभी {{remainAmount}} पुरस्कार बाकी हैं। कार्य पूरे करके उन्हें पाएं!',
    },
    newbie_task_done: {
      title: 'कार्य पूरा हुआ',
      body: 'कार्य पूरा हुआ: "{{taskName}}"! {{rewardAmount}} पुरस्कार प्राप्त करने के लिए तैयार है।',
    },
    newbie_reward_claimed: {
      title: 'न्यूबी पुरस्कार जमा हुआ',
      body: 'न्यूबी पुरस्कार जमा हुआ: {{rewardAmount}} आपके बोनस बैलेंस में जोड़ा गया।',
    },
    newbie_expiring: {
      title: 'न्यूबी प्रोग्राम समाप्त होने वाला है',
      body: 'आपका न्यूबी प्रोग्राम {{daysLeft}} दिनों में समाप्त होगा। न लिए गए {{remainAmount}} पुरस्कार समाप्त हो जाएंगे — अभी प्राप्त करें!',
    },
    challenge_intro: {
      title: 'एडवांस्ड चैलेंज अनलॉक',
      body: 'न्यूबी प्रोग्राम पूरा! "ट्रेडिंग चैलेंज" अब अनलॉक है: ट्रेडिंग, जमा और लाभ लक्ष्यों के 28 साप्ताहिक/मासिक कार्य — प्रति माह {{monthlyPool}} USD तक। अभी शुरू करें!',
    },
    challenge_task_done: {
      title: 'चैलेंज कार्य पूरा',
      body: 'ट्रेडिंग चैलेंज: "{{taskName}}" हासिल! {{rewardAmount}} पुरस्कार प्राप्त करने के लिए तैयार है। नोट: न लिए गए पुरस्कार अवधि के अंत में समाप्त हो जाएंगे — जल्दी प्राप्त करें!',
    },
    challenge_reward_claimed: {
      title: 'चैलेंज पुरस्कार जमा हुआ',
      body: 'चैलेंज पुरस्कार {{rewardAmount}} आपके बोनस खाते में जमा हुआ (अनलॉक होने की प्रतीक्षा में जाता है, निकासी योग्य बैलेंस शर्त पूरी होने पर स्वतः अनलॉक होता है; बोनस निकाला नहीं जा सकता)।',
    },
    challenge_week_remainder: {
      title: 'साप्ताहिक चैलेंज पुरस्कार बाकी',
      body: 'ट्रेडिंग चैलेंज साप्ताहिक रिपोर्ट: इस सप्ताह अभी {{remainAmount}} पुरस्कार हासिल किए जा सकते हैं। न लिए गए पुरस्कार रविवार 24:00 (UTC+8) के बाद समाप्त हो जाएंगे — बाकी कार्य अभी पूरे करें!',
    },
    challenge_month_remainder: {
      title: 'मासिक चैलेंज पुरस्कार बाकी',
      body: 'ट्रेडिंग चैलेंज मासिक रिपोर्ट: इस महीने अभी {{remainAmount}} पुरस्कार हासिल किए जा सकते हैं। न लिए गए पुरस्कार महीने के अंत में समाप्त हो जाएंगे — लगे रहें!',
    },
    challenge_period_reset: {
      title: 'नई चैलेंज अवधि शुरू',
      body: 'ट्रेडिंग चैलेंज की नई अवधि शुरू हो गई है! साप्ताहिक/मासिक कार्य रीफ़्रेश हो गए हैं — नए पुरस्कार आपका इंतज़ार कर रहे हैं। अभी देखें!',
    },
    invite_friend_demo_trade: {
      title: 'मित्र की गतिविधि',
      body: 'आपके आमंत्रित मित्र {{friendNickname}} ने डेमो ट्रेड पूरा किया — आमंत्रण पुरस्कारों के और करीब!',
    },
    invite_friend_deposit: {
      title: 'मित्र ने जमा किया',
      body: 'अच्छी खबर! आपके मित्र {{friendNickname}} ने पहली जमा राशि की। अभी आमंत्रण पुरस्कार देखें।',
    },
    invite_friend_real_trade: {
      title: 'मित्र का रियल ट्रेड',
      body: 'आपके मित्र {{friendNickname}} ने इस सप्ताह रियल ट्रेड किया। कमीशन हर सप्ताह जमा होता रहेगा।',
    },
    invite_reward_claimable: {
      title: 'आमंत्रण पुरस्कार तैयार',
      body: 'आमंत्रण पुरस्कार तैयार: {{friendNickname}} नए स्तर पर पहुंचे। {{rewardAmount}} आपका इंतज़ार कर रहा है!',
    },
    invite_reward_claimed: {
      title: 'आमंत्रण पुरस्कार जमा हुआ',
      body: 'आमंत्रण पुरस्कार जमा हुआ: {{rewardAmount}} (स्तर L{{level}}) आपके खाते के बैलेंस में जोड़ा गया (नकद, ट्रेडिंग या निकासी हेतु उपलब्ध)।',
    },
    rebate_paid: {
      title: 'रिबेट जमा हुआ',
      body: 'रिबेट जमा हुआ: {{rebateAmount}} (इस सप्ताह के {{validOrders}} मान्य ट्रेड से) आपके खाते में जोड़ा गया।',
    },
    rebate_reversed: {
      title: 'रिबेट समायोजन',
      body: 'समायोजन सूचना: {{period}} की {{rebateAmount}} रिबेट वापस ली गई। विवरण के लिए रिबेट पेज देखें।',
    },
    rebate_rejected: {
      title: 'रिबेट स्वीकृत नहीं हुआ',
      body: 'इस सप्ताह की रिबेट स्वीकृत नहीं हुई: {{reason}}। सवाल हों तो सहायता टीम से संपर्क करें।',
    },
    checkin_month_started: {
      title: 'चेक-इन चैलेंज शुरू',
      body: '{{month}} माह का ट्रेडिंग चेक-इन चैलेंज शुरू हो गया! चेक-इन के लिए ट्रेड करें और {{rewardAmount}} तक पाएं।',
    },
    checkin_weekly_reminder: {
      title: 'चेक-इन अनुस्मारक',
      body: 'चेक-इन अनुस्मारक: इस महीने {{checkedCount}} दिन चेक-इन हुआ। पुरस्कार पाने के लिए ट्रेड करते रहें!',
    },
    checkin_daily_reminder: {
      title: 'आज चेक-इन नहीं हुआ',
      body: 'आज आपने अभी चेक-इन नहीं किया: चेक-इन के लिए 1 ट्रेड पूरा करें। सिलसिला न टूटने दें!',
    },
    checkin_success: {
      title: 'चेक-इन सफल',
      body: 'चेक-इन सफल! इस महीने {{checkedCount}} दिन — स्तर पुरस्कार अनलॉक करने के लिए आगे बढ़ें।',
    },
    checkin_reward_claimed: {
      title: 'चेक-इन पुरस्कार जमा हुआ',
      body: 'चेक-इन पुरस्कार जमा हुआ: {{tierName}} ({{rewardAmount}}) आपके बोनस बैलेंस में जोड़ा गया।',
    },
    kyc_identity_approved: {
      title: 'पहचान सत्यापित',
      body: 'पहचान सत्यापन स्वीकृत! सभी ट्रेडिंग सुविधाएं अनलॉक हैं — अभी ट्रेडिंग शुरू करें।',
    },
    kyc_identity_rejected: {
      title: 'पहचान सत्यापन विफल',
      body: 'पहचान सत्यापन विफल: {{reason}}। कृपया सुधार कर दोबारा सबमिट करें।',
    },
    kyc_address_approved: {
      title: 'पता सत्यापित',
      body: 'पता सत्यापन स्वीकृत। अब आप निकासी कर सकते हैं।',
    },
    kyc_address_rejected: {
      title: 'पता सत्यापन विफल',
      body: 'पता सत्यापन विफल: {{reason}}। कृपया सुधार कर दोबारा सबमिट करें।',
    },
    product_new_listed: {
      title: 'नया इंस्ट्रूमेंट लिस्टेड',
      body: 'नया इंस्ट्रूमेंट: {{symbolName}} ({{symbol}}) अब ट्रेडिंग के लिए उपलब्ध है!',
    },
    MP_MOMENTUM_CALL: {
      title: '{{testTag}}🚀 {{product}} 1 मिनट में {{pct}}% उछला!',
      body: 'खरीदारों का पूरा दबदबा है — तेज़ हलचल दर्ज हुई। अभी अगले 1 मिनट के ऑप्शन में उतरें और तेज़ी का फ़ायदा उठाएं!',
    },
    MP_MOMENTUM_PUT: {
      title: '{{testTag}}⚠ {{product}} 1 मिनट में {{pct}}% गिरा!',
      body: 'विक्रेताओं ने कीमत पर तेज़ दबाव डाला — भारी बिकवाली दर्ज हुई। अभी पुट ऑप्शन खरीदें और गिरावट के साथ चलें!',
    },
    MP_STREAK_BULL: {
      title: '{{testTag}}🔥 {{product}} में लगातार {{n}} हरे कैंडल!',
      body: 'एकतरफ़ा तेज़ी का रुझान बन रहा है — मोमेंटम जारी रहने की संभावना है। कॉल ऑप्शन के साथ रुझान में शामिल हों।',
    },
    MP_STREAK_BEAR: {
      title: '{{testTag}}📉 {{product}} में लगातार {{n}} लाल कैंडल! विक्रेता हावी',
      body: 'विक्रेता कीमत पर भारी दबाव डाल रहे हैं, अभी तल का संकेत नहीं। तुरंत पुट ऑप्शन तैयार करें।',
    },
    MP_FALSE_BREAK_UP: {
      title: '{{testTag}}🎯 बुल ट्रैप! {{product}} का ब्रेकआउट विफल',
      body: 'कीमत ने अभी {{price}} छुआ और तुरंत पीछे धकेल दी गई — ऊपर बहुत मज़बूत प्रतिरोध है। रिवर्सल पुष्ट, अभी पुट ऑप्शन खरीदें!',
    },
    MP_FALSE_BREAK_DOWN: {
      title: '{{testTag}}🔄 {{product}} नीचे ब्रेकआउट विफल — तेज़ रिकवरी!',
      body: 'नीचे का सपोर्ट बहुत मज़बूत है, बिकवाली विफल हुई। अभी कॉल ऑप्शन खरीदकर रिबाउंड पकड़ें!',
    },
    MP_SPREAD: {
      title: '{{testTag}}🚨 {{product}} में तरलता घटी, स्प्रेड असामान्य रूप से बढ़ा!',
      body: 'बिड-आस्क स्प्रेड अचानक बढ़ गया। बड़ी अस्थिरता आ सकती है — ऑर्डर बुक पर नज़र रखें और तैयार रहें।',
    },
  },
  ko: {
    register_welcome: {
      title: 'JPM Trading에 오신 것을 환영합니다',
      body: '뉴비 프로그램을 완료하고 최대 {{bonusAmount}} 보상을 받으세요. 지금 시작하세요!',
    },
    password_changed: {
      title: '비밀번호가 변경되었습니다',
      body: '로그인 비밀번호가 변경되었습니다. 본인이 아니라면 즉시 고객센터에 문의하세요.',
    },
    deposit_approved: {
      title: '입금이 완료되었습니다',
      body: '입금 완료: {{amount}}이(가) 실계좌에 입금되었습니다. 지금 거래를 시작하세요!',
    },
    deposit_rejected: {
      title: '입금이 승인되지 않았습니다',
      body: '입금이 승인되지 않았습니다: {{reason}}. 문의 사항은 고객센터로 연락하세요.',
    },
    withdraw_paid: {
      title: '출금이 지급되었습니다',
      body: '출금 완료: {{amount}}이(가) 수취 계좌로 지급되었습니다.',
    },
    withdraw_rejected: {
      title: '출금이 승인되지 않았습니다',
      body: '출금이 승인되지 않았습니다: {{reason}}. 자금이 잔액으로 반환되었습니다.',
    },
    trade_opened: {
      title: '주문이 접수되었습니다',
      body: '주문 접수: {{direction}} {{symbol}}, 투자 {{amount}}, {{duration}} 후 정산됩니다.',
    },
    trade_settled_win: {
      title: '거래 수익',
      body: '축하합니다! {{symbol}} 주문이 {{pnl}} 수익으로 정산되어 잔액에 반영되었습니다.',
    },
    trade_settled_lose: {
      title: '주문이 정산되었습니다',
      body: '{{symbol}} 주문이 {{pnl}}로 정산되었습니다. 시장에는 항상 새로운 기회가 있습니다.',
    },
    trade_first_real: {
      title: '첫 실거래 완료',
      body: '첫 실거래를 완료했습니다! 계속 거래하면 더 많은 보상을 받을 수 있습니다.',
    },
    newbie_weekly_remainder: {
      title: '뉴비 보상 대기 중',
      body: '뉴비 프로그램 알림: 아직 {{remainAmount}}의 보상을 받을 수 있습니다. 미션을 완료해 받아가세요!',
    },
    newbie_task_done: {
      title: '미션 완료',
      body: '미션 완료: "{{taskName}}"! {{rewardAmount}} 보상을 받을 수 있습니다.',
    },
    newbie_reward_claimed: {
      title: '뉴비 보상 지급',
      body: '뉴비 보상 지급: {{rewardAmount}}이(가) 보너스 잔액에 추가되었습니다.',
    },
    newbie_expiring: {
      title: '뉴비 프로그램 만료 예정',
      body: '뉴비 프로그램이 {{daysLeft}}일 후 종료됩니다. 미수령 {{remainAmount}} 보상은 만료됩니다 — 지금 받으세요!',
    },
    challenge_intro: {
      title: '심화 챌린지 잠금 해제',
      body: '뉴비 프로그램 완료! "트레이딩 챌린지"가 잠금 해제되었습니다: 거래, 입금, 수익 목표의 주간/월간 미션 28개, 월 최대 {{monthlyPool}} USD 보상. 지금 도전하세요!',
    },
    challenge_task_done: {
      title: '챌린지 미션 완료',
      body: '트레이딩 챌린지: "{{taskName}}" 달성! {{rewardAmount}} 보상을 받을 수 있습니다. 참고: 미수령 보상은 기간 종료 시 소멸되니 서둘러 받으세요!',
    },
    challenge_reward_claimed: {
      title: '챌린지 보상 지급',
      body: '챌린지 보상 {{rewardAmount}}이(가) 보너스 계좌에 지급되었습니다 (잠금 해제 대기 상태로 들어가며, 출금 가능 잔액이 조건을 충족하면 자동 해제됩니다. 보너스는 출금할 수 없습니다).',
    },
    challenge_week_remainder: {
      title: '주간 챌린지 보상 대기',
      body: '트레이딩 챌린지 주간 리포트: 이번 주에 아직 {{remainAmount}}의 보상을 달성할 수 있습니다. 미수령 보상은 일요일 24:00 (UTC+8) 이후 소멸됩니다 — 남은 미션을 서둘러 완료하세요!',
    },
    challenge_month_remainder: {
      title: '월간 챌린지 보상 대기',
      body: '트레이딩 챌린지 월간 리포트: 이번 달에 아직 {{remainAmount}}의 보상을 달성할 수 있습니다. 미수령 보상은 월말에 소멸됩니다 — 계속 도전하세요!',
    },
    challenge_period_reset: {
      title: '새 챌린지 기간 시작',
      body: '트레이딩 챌린지의 새 기간이 시작되었습니다! 주간/월간 미션이 갱신되었으며 새로운 보상이 기다리고 있습니다. 지금 확인하세요!',
    },
    invite_friend_demo_trade: {
      title: '친구 활동',
      body: '초대한 친구 {{friendNickname}}이(가) 데모 거래를 완료했습니다 — 초대 보상에 한 걸음 더 가까워졌습니다!',
    },
    invite_friend_deposit: {
      title: '친구가 입금했습니다',
      body: '좋은 소식입니다! 친구 {{friendNickname}}이(가) 첫 입금을 완료했습니다. 지금 초대 보상을 확인하세요.',
    },
    invite_friend_real_trade: {
      title: '친구의 실거래',
      body: '친구 {{friendNickname}}이(가) 이번 주 실거래를 진행했습니다. 리베이트는 매주 계속 적립됩니다.',
    },
    invite_reward_claimable: {
      title: '초대 보상 수령 가능',
      body: '초대 보상 수령 가능: {{friendNickname}}이(가) 새 티어에 도달했습니다. {{rewardAmount}}이(가) 기다리고 있습니다!',
    },
    invite_reward_claimed: {
      title: '초대 보상 지급',
      body: '초대 보상 지급: {{rewardAmount}} (L{{level}} 티어)이(가) 계정 잔액에 추가되었습니다 (현금, 거래 또는 출금 가능).',
    },
    rebate_paid: {
      title: '리베이트 지급',
      body: '리베이트 지급: {{rebateAmount}} (이번 주 유효 거래 {{validOrders}}건)이(가) 계좌에 추가되었습니다.',
    },
    rebate_reversed: {
      title: '리베이트 조정',
      body: '조정 안내: {{period}} 기간의 리베이트 {{rebateAmount}}이(가) 취소되었습니다. 자세한 내용은 리베이트 페이지를 확인하세요.',
    },
    rebate_rejected: {
      title: '리베이트 승인되지 않음',
      body: '이번 주 리베이트가 승인되지 않았습니다: {{reason}}. 문의 사항은 고객센터로 연락하세요.',
    },
    checkin_month_started: {
      title: '체크인 챌린지 시작',
      body: '{{month}}월 트레이딩 체크인 챌린지가 시작되었습니다! 거래로 체크인하고 최대 {{rewardAmount}}을(를) 받으세요.',
    },
    checkin_weekly_reminder: {
      title: '체크인 알림',
      body: '체크인 알림: 이번 달 {{checkedCount}}일 체크인했습니다. 계속 거래하고 보상을 받으세요!',
    },
    checkin_daily_reminder: {
      title: '오늘 체크인 전',
      body: '오늘 아직 체크인하지 않았습니다: 거래 1건을 완료해 체크인하세요. 연속 기록을 이어가세요!',
    },
    checkin_success: {
      title: '체크인 완료',
      body: '체크인 완료! 이번 달 {{checkedCount}}일 — 계속하여 티어 보상을 잠금 해제하세요.',
    },
    checkin_reward_claimed: {
      title: '체크인 보상 지급',
      body: '체크인 보상 지급: {{tierName}} ({{rewardAmount}})이(가) 보너스 잔액에 추가되었습니다.',
    },
    kyc_identity_approved: {
      title: '신원 인증 완료',
      body: '신원 인증이 승인되었습니다! 모든 거래 기능이 잠금 해제되었으니 지금 거래를 시작하세요.',
    },
    kyc_identity_rejected: {
      title: '신원 인증 실패',
      body: '신원 인증 실패: {{reason}}. 수정 후 다시 제출해 주세요.',
    },
    kyc_address_approved: {
      title: '주소 인증 완료',
      body: '주소 인증이 승인되었습니다. 이제 출금이 가능합니다.',
    },
    kyc_address_rejected: {
      title: '주소 인증 실패',
      body: '주소 인증 실패: {{reason}}. 수정 후 다시 제출해 주세요.',
    },
    product_new_listed: {
      title: '신규 종목 상장',
      body: '신규 종목 상장: {{symbolName}} ({{symbol}})이(가) 거래 가능해졌습니다!',
    },
    MP_MOMENTUM_CALL: {
      title: '{{testTag}}🚀 {{product}} 1분 만에 {{pct}}% 급등!',
      body: '매수세가 압도적이며 급격한 움직임이 포착되었습니다. 다음 1분 옵션에 지금 진입해 상승 흐름을 잡으세요!',
    },
    MP_MOMENTUM_PUT: {
      title: '{{testTag}}⚠ {{product}} 1분 만에 {{pct}}% 급락!',
      body: '매도세가 갑자기 가격을 강하게 눌렀습니다. 지금 풋 옵션을 매수해 하락 흐름에 올라타세요!',
    },
    MP_STREAK_BULL: {
      title: '{{testTag}}🔥 {{product}} {{n}}연속 양봉! 추세 매우 강함',
      body: '한 방향 상승 추세가 형성되어 관성이 이어질 가능성이 높습니다. 콜 옵션으로 추세에 올라타 수익을 챙기세요.',
    },
    MP_STREAK_BEAR: {
      title: '{{testTag}}📉 {{product}} {{n}}연속 음봉! 매도세 주도',
      body: '매도세가 가격을 압도하고 있으며 아직 바닥 신호가 없습니다. 지금 바로 풋 옵션을 준비하세요.',
    },
    MP_FALSE_BREAK_UP: {
      title: '{{testTag}}🎯 불 트랩! {{product}} 돌파 실패 후 급락',
      body: '방금 {{price}}을(를) 터치한 뒤 빠르게 밀려났습니다 — 위쪽 저항이 매우 강합니다. 반전이 확인되었으니 지금 풋 옵션을 매수하세요!',
    },
    MP_FALSE_BREAK_DOWN: {
      title: '{{testTag}}🔄 {{product}} 하방 돌파 실패, 즉시 회복!',
      body: '아래쪽 지지가 매우 견고해 매도 공세가 실패했습니다. 지금 콜 옵션으로 반등을 잡으세요!',
    },
    MP_SPREAD: {
      title: '{{testTag}}🚨 {{product}} 유동성 급감, 스프레드 비정상 확대!',
      body: '매수-매도 스프레드가 갑자기 벌어졌습니다. 큰 변동성이 임박할 가능성이 높으니 호가창을 주의 깊게 살피고 대비하세요.',
    },
  },
  ja: {
    register_welcome: {
      title: 'JPM Tradingへようこそ',
      body: '新規プログラムを完了して最大{{bonusAmount}}の報酬を受け取りましょう。今すぐ始めましょう！',
    },
    password_changed: {
      title: 'パスワードを変更しました',
      body: 'ログインパスワードが変更されました。お心当たりがない場合は、すぐにサポートへご連絡ください。',
    },
    deposit_approved: {
      title: '入金が反映されました',
      body: '入金完了：{{amount}}がリアル口座に反映されました。今すぐ取引を始めましょう！',
    },
    deposit_rejected: {
      title: '入金が承認されませんでした',
      body: '入金は承認されませんでした：{{reason}}。ご不明な点はサポートまでお問い合わせください。',
    },
    withdraw_paid: {
      title: '出金が完了しました',
      body: '出金完了：{{amount}}を受取口座へ送金しました。',
    },
    withdraw_rejected: {
      title: '出金が承認されませんでした',
      body: '出金は承認されませんでした：{{reason}}。資金は残高に戻されました。',
    },
    trade_opened: {
      title: '注文が完了しました',
      body: '注文完了：{{direction}} {{symbol}}、投資額{{amount}}、{{duration}}後に決済されます。',
    },
    trade_settled_win: {
      title: '取引利益',
      body: 'おめでとうございます！{{symbol}}の注文が{{pnl}}の利益で決済され、残高に反映されました。',
    },
    trade_settled_lose: {
      title: '注文が決済されました',
      body: '{{symbol}}の注文が{{pnl}}で決済されました。市場には常に新たな機会があります。',
    },
    trade_first_real: {
      title: '初回のリアル取引を達成',
      body: '初回のリアル取引を完了しました！取引を続けてさらに報酬をアンロックしましょう。',
    },
    newbie_weekly_remainder: {
      title: '新規報酬が受取可能',
      body: '新規プログラムのお知らせ：まだ{{remainAmount}}の報酬を受け取れます。タスクを完了して獲得しましょう！',
    },
    newbie_task_done: {
      title: 'タスク完了',
      body: 'タスク完了：「{{taskName}}」を達成しました。{{rewardAmount}}の報酬を受取可能です。',
    },
    newbie_reward_claimed: {
      title: '新規報酬が反映されました',
      body: '新規報酬が反映されました：{{rewardAmount}}がボーナス残高に追加されました。',
    },
    newbie_expiring: {
      title: '新規プログラム終了間近',
      body: '新規プログラムは{{daysLeft}}日後に終了します。未受取の{{remainAmount}}の報酬は失効します。今すぐ受け取りましょう！',
    },
    challenge_intro: {
      title: 'アドバンスチャレンジをアンロック',
      body: '新規プログラム完了！「トレーディングチャレンジ」がアンロックされました：取引・入金・利益目標の週次/月次タスク28件、月間最大{{monthlyPool}} USDの報酬。今すぐ挑戦しましょう！',
    },
    challenge_task_done: {
      title: 'チャレンジタスク完了',
      body: 'トレーディングチャレンジ：「{{taskName}}」を達成しました。{{rewardAmount}}の報酬を受取可能です。注意：未受取の報酬は期間終了時に失効します。お早めに受け取ってください！',
    },
    challenge_reward_claimed: {
      title: 'チャレンジ報酬が反映されました',
      body: 'チャレンジ報酬{{rewardAmount}}がボーナス口座に反映されました（アンロック待ちに入り、出金可能残高が条件を満たすと自動でアンロックされます。ボーナスは出金できません）。',
    },
    challenge_week_remainder: {
      title: '週次チャレンジ報酬が受取可能',
      body: 'トレーディングチャレンジ週次レポート：今週はまだ{{remainAmount}}の報酬を達成できます。未受取分は日曜24:00（UTC+8）以降に失効します。残りのタスクをお早めに完了しましょう！',
    },
    challenge_month_remainder: {
      title: '月次チャレンジ報酬が受取可能',
      body: 'トレーディングチャレンジ月次レポート：今月はまだ{{remainAmount}}の報酬を達成できます。未受取分は月末に失効します。引き続き頑張りましょう！',
    },
    challenge_period_reset: {
      title: '新しいチャレンジ期間が開始',
      body: 'トレーディングチャレンジの新しい期間が始まりました！週次/月次タスクが更新され、新しい報酬が待っています。今すぐチェック！',
    },
    invite_friend_demo_trade: {
      title: '友だちのアクティビティ',
      body: '招待した友だち{{friendNickname}}がデモ取引を完了しました。招待報酬まであと一歩です！',
    },
    invite_friend_deposit: {
      title: '友だちが入金しました',
      body: '朗報です！友だち{{friendNickname}}が初回入金を完了しました。今すぐ招待報酬を確認しましょう。',
    },
    invite_friend_real_trade: {
      title: '友だちのリアル取引',
      body: '友だち{{friendNickname}}が今週リアル取引を行いました。リベートは毎週積み上がります。',
    },
    invite_reward_claimable: {
      title: '招待報酬を受取可能',
      body: '招待報酬を受取可能：{{friendNickname}}が新しいティアに到達しました。{{rewardAmount}}が待っています！',
    },
    invite_reward_claimed: {
      title: '招待報酬が反映されました',
      body: '招待報酬が反映されました：{{rewardAmount}}（L{{level}}ティア）がアカウント残高に追加されました（現金、取引・出金に利用可能）。',
    },
    rebate_paid: {
      title: 'リベートが反映されました',
      body: 'リベートが反映されました：{{rebateAmount}}（今週の有効取引{{validOrders}}件分）が口座に追加されました。',
    },
    rebate_reversed: {
      title: 'リベート調整',
      body: '調整のお知らせ：{{period}}のリベート{{rebateAmount}}が取り消されました。詳細はリベートページをご確認ください。',
    },
    rebate_rejected: {
      title: 'リベートが承認されませんでした',
      body: '今週のリベートは承認されませんでした：{{reason}}。ご不明な点はサポートまでお問い合わせください。',
    },
    checkin_month_started: {
      title: 'チェックインチャレンジ開始',
      body: '{{month}}月のトレーディングチェックインチャレンジが始まりました！取引でチェックインして最大{{rewardAmount}}を獲得しましょう。',
    },
    checkin_weekly_reminder: {
      title: 'チェックインのお知らせ',
      body: 'チェックインのお知らせ：今月は{{checkedCount}}日チェックイン済みです。取引を続けて報酬を獲得しましょう！',
    },
    checkin_daily_reminder: {
      title: '本日未チェックイン',
      body: '本日はまだチェックインしていません：取引1件を完了するとチェックインできます。連続記録を途切れさせないように！',
    },
    checkin_success: {
      title: 'チェックイン完了',
      body: 'チェックイン完了！今月{{checkedCount}}日 — この調子でティア報酬をアンロックしましょう。',
    },
    checkin_reward_claimed: {
      title: 'チェックイン報酬が反映されました',
      body: 'チェックイン報酬が反映されました：{{tierName}}（{{rewardAmount}}）がボーナス残高に追加されました。',
    },
    kyc_identity_approved: {
      title: '本人確認が完了しました',
      body: '本人確認が承認されました！すべての取引機能が利用可能です。今すぐ取引を始めましょう。',
    },
    kyc_identity_rejected: {
      title: '本人確認に失敗しました',
      body: '本人確認に失敗しました：{{reason}}。修正のうえ再提出してください。',
    },
    kyc_address_approved: {
      title: '住所確認が完了しました',
      body: '住所確認が承認されました。出金がご利用いただけます。',
    },
    kyc_address_rejected: {
      title: '住所確認に失敗しました',
      body: '住所確認に失敗しました：{{reason}}。修正のうえ再提出してください。',
    },
    product_new_listed: {
      title: '新規銘柄が上場しました',
      body: '新規銘柄が上場：{{symbolName}}（{{symbol}}）が取引可能になりました！',
    },
    MP_MOMENTUM_CALL: {
      title: '{{testTag}}🚀 {{product}} が1分で{{pct}}%急騰！',
      body: '買いが圧倒的に優勢で、急激な値動きを検知しました。次の1分オプションに今すぐエントリーして上昇波を捉えましょう！',
    },
    MP_MOMENTUM_PUT: {
      title: '{{testTag}}⚠ {{product}} が1分で{{pct}}%急落！',
      body: '売りが突然価格を強く叩き、重い売り圧力が発生しています。今すぐプットオプションを買って下落に乗りましょう！',
    },
    MP_STREAK_BULL: {
      title: '{{testTag}}🔥 {{product}} が{{n}}本連続陽線！トレンド極めて強い',
      body: '一方向の上昇トレンドが形成され、慣性が続く可能性が高いです。コールオプションでトレンドに乗って利益を取りましょう。',
    },
    MP_STREAK_BEAR: {
      title: '{{testTag}}📉 {{product}} に{{n}}本連続陰線！売り優勢',
      body: '売りが価格を押し下げ、まだ底打ちの兆しはありません。今すぐプットオプションを仕込みましょう。',
    },
    MP_FALSE_BREAK_UP: {
      title: '{{testTag}}🎯 ブルトラップ！{{product}} のブレイク失敗',
      body: '{{price}}にタッチ後すぐに押し戻されました — 上値の抵抗は非常に強いです。反転が確認されたので、今すぐプットオプションを買いましょう！',
    },
    MP_FALSE_BREAK_DOWN: {
      title: '{{testTag}}🔄 {{product}} の下抜け失敗、急速に回復！',
      body: '下値のサポートは非常に強固で、売り込みは失敗しました。今すぐコールオプションで反発を捉えましょう！',
    },
    MP_SPREAD: {
      title: '{{testTag}}🚨 {{product}} 流動性が急減、スプレッドが異常拡大！',
      body: 'ビッド・アスクスプレッドが突然拡大しました。大きな変動が近い可能性が高いので、板情報を注視して備えましょう。',
    },
  },
  bn: {
    register_welcome: {
      title: 'JPM Trading-এ স্বাগতম',
      body: 'নিউবি প্রোগ্রাম সম্পন্ন করুন এবং সর্বোচ্চ {{bonusAmount}} পুরস্কার পান। এখনই শুরু করুন!',
    },
    password_changed: {
      title: 'পাসওয়ার্ড পরিবর্তন হয়েছে',
      body: 'আপনার লগইন পাসওয়ার্ড পরিবর্তন করা হয়েছে। আপনি না করে থাকলে অবিলম্বে সাপোর্টে যোগাযোগ করুন।',
    },
    deposit_approved: {
      title: 'ডিপোজিট জমা হয়েছে',
      body: 'ডিপোজিট জমা হয়েছে: {{amount}} আপনার রিয়েল অ্যাকাউন্টে যোগ করা হয়েছে। এখনই ট্রেডিং শুরু করুন!',
    },
    deposit_rejected: {
      title: 'ডিপোজিট অনুমোদিত হয়নি',
      body: 'আপনার ডিপোজিট অনুমোদিত হয়নি: {{reason}}। প্রশ্ন থাকলে সাপোর্টে যোগাযোগ করুন।',
    },
    withdraw_paid: {
      title: 'উইথড্রয়াল পরিশোধ হয়েছে',
      body: 'উইথড্রয়াল পরিশোধ হয়েছে: {{amount}} আপনার পেমেন্ট অ্যাকাউন্টে পাঠানো হয়েছে।',
    },
    withdraw_rejected: {
      title: 'উইথড্রয়াল অনুমোদিত হয়নি',
      body: 'আপনার উইথড্রয়াল অনুমোদিত হয়নি: {{reason}}। অর্থ আপনার ব্যালেন্সে ফেরত দেওয়া হয়েছে।',
    },
    trade_opened: {
      title: 'অর্ডার সফল',
      body: 'অর্ডার সফল: {{direction}} {{symbol}}, বিনিয়োগ {{amount}}, {{duration}} পরে নিষ্পত্তি হবে।',
    },
    trade_settled_win: {
      title: 'ট্রেড লাভ',
      body: 'অভিনন্দন! আপনার {{symbol}} অর্ডার {{pnl}} লাভে নিষ্পত্তি হয়েছে এবং ব্যালেন্সে যোগ হয়েছে।',
    },
    trade_settled_lose: {
      title: 'অর্ডার নিষ্পত্তি হয়েছে',
      body: 'আপনার {{symbol}} অর্ডার {{pnl}} নিয়ে নিষ্পত্তি হয়েছে। বাজারে সবসময় নতুন সুযোগ থাকে।',
    },
    trade_first_real: {
      title: 'প্রথম রিয়েল ট্রেড সম্পন্ন',
      body: 'আপনি আপনার প্রথম রিয়েল ট্রেড সম্পন্ন করেছেন! আরও পুরস্কার আনলক করতে ট্রেড চালিয়ে যান।',
    },
    newbie_weekly_remainder: {
      title: 'নিউবি পুরস্কার অপেক্ষায়',
      body: 'নিউবি প্রোগ্রামের রিমাইন্ডার: আপনার এখনও {{remainAmount}} পুরস্কার দাবি করার বাকি আছে। টাস্ক সম্পন্ন করে নিন!',
    },
    newbie_task_done: {
      title: 'টাস্ক সম্পন্ন',
      body: 'টাস্ক সম্পন্ন: "{{taskName}}"! {{rewardAmount}} পুরস্কার দাবি করার জন্য প্রস্তুত।',
    },
    newbie_reward_claimed: {
      title: 'নিউবি পুরস্কার জমা হয়েছে',
      body: 'নিউবি পুরস্কার জমা হয়েছে: {{rewardAmount}} আপনার বোনাস ব্যালেন্সে যোগ হয়েছে।',
    },
    newbie_expiring: {
      title: 'নিউবি প্রোগ্রাম শেষ হচ্ছে',
      body: 'আপনার নিউবি প্রোগ্রাম {{daysLeft}} দিনে শেষ হবে। দাবি না করা {{remainAmount}} পুরস্কার মেয়াদোত্তীর্ণ হবে — এখনই দাবি করুন!',
    },
    challenge_intro: {
      title: 'অ্যাডভান্সড চ্যালেঞ্জ আনলক',
      body: 'নিউবি প্রোগ্রাম সম্পন্ন! "ট্রেডিং চ্যালেঞ্জ" এখন আনলক হয়েছে: ট্রেডিং, ডিপোজিট ও লাভের লক্ষ্যসহ সাপ্তাহিক/মাসিক ২৮টি টাস্ক — মাসে সর্বোচ্চ {{monthlyPool}} USD পুরস্কার। এখনই শুরু করুন!',
    },
    challenge_task_done: {
      title: 'চ্যালেঞ্জ টাস্ক সম্পন্ন',
      body: 'ট্রেডিং চ্যালেঞ্জ: "{{taskName}}" অর্জিত! {{rewardAmount}} পুরস্কার দাবি করার জন্য প্রস্তুত। নোট: দাবি না করা পুরস্কার সময়কাল শেষে মেয়াদোত্তীর্ণ হবে — দ্রুত দাবি করুন!',
    },
    challenge_reward_claimed: {
      title: 'চ্যালেঞ্জ পুরস্কার জমা হয়েছে',
      body: 'চ্যালেঞ্জ পুরস্কার {{rewardAmount}} আপনার বোনাস অ্যাকাউন্টে জমা হয়েছে (আনলক-অপেক্ষমাণ অবস্থায় যাবে, উত্তোলনযোগ্য ব্যালেন্স শর্ত পূরণ হলে স্বয়ংক্রিয়ভাবে আনলক হবে; বোনাস উত্তোলনযোগ্য নয়)।',
    },
    challenge_week_remainder: {
      title: 'সাপ্তাহিক চ্যালেঞ্জ পুরস্কার অপেক্ষায়',
      body: 'ট্রেডিং চ্যালেঞ্জ সাপ্তাহিক রিপোর্ট: এই সপ্তাহে এখনও {{remainAmount}} পুরস্কার অর্জন করা সম্ভব। দাবি না করা পুরস্কার রবিবার 24:00 (UTC+8) এর পরে মেয়াদোত্তীর্ণ হবে — বাকি টাস্ক এখনই সম্পন্ন করুন!',
    },
    challenge_month_remainder: {
      title: 'মাসিক চ্যালেঞ্জ পুরস্কার অপেক্ষায়',
      body: 'ট্রেডিং চ্যালেঞ্জ মাসিক রিপোর্ট: এই মাসে এখনও {{remainAmount}} পুরস্কার অর্জন করা সম্ভব। দাবি না করা পুরস্কার মাস শেষে মেয়াদোত্তীর্ণ হবে — চালিয়ে যান!',
    },
    challenge_period_reset: {
      title: 'নতুন চ্যালেঞ্জ সময়কাল শুরু',
      body: 'ট্রেডিং চ্যালেঞ্জের নতুন সময়কাল শুরু হয়েছে! সাপ্তাহিক/মাসিক টাস্ক রিফ্রেশ হয়েছে — নতুন পুরস্কার আপনার অপেক্ষায়। এখনই দেখুন!',
    },
    invite_friend_demo_trade: {
      title: 'বন্ধুর কার্যকলাপ',
      body: 'আপনার আমন্ত্রিত বন্ধু {{friendNickname}} একটি ডেমো ট্রেড সম্পন্ন করেছে — আমন্ত্রণ পুরস্কারের আরও কাছে!',
    },
    invite_friend_deposit: {
      title: 'বন্ধু ডিপোজিট করেছে',
      body: 'সুখবর! আপনার বন্ধু {{friendNickname}} প্রথম ডিপোজিট করেছে। এখনই আমন্ত্রণ পুরস্কার দেখুন।',
    },
    invite_friend_real_trade: {
      title: 'বন্ধুর রিয়েল ট্রেড',
      body: 'আপনার বন্ধু {{friendNickname}} এই সপ্তাহে রিয়েল ট্রেড করেছে। রিবেট প্রতি সপ্তাহে জমা হতে থাকবে।',
    },
    invite_reward_claimable: {
      title: 'আমন্ত্রণ পুরস্কার প্রস্তুত',
      body: 'আমন্ত্রণ পুরস্কার প্রস্তুত: {{friendNickname}} নতুন স্তরে পৌঁছেছে। {{rewardAmount}} আপনার অপেক্ষায়!',
    },
    invite_reward_claimed: {
      title: 'আমন্ত্রণ পুরস্কার জমা হয়েছে',
      body: 'আমন্ত্রণ পুরস্কার জমা হয়েছে: {{rewardAmount}} (স্তর L{{level}}) আপনার অ্যাকাউন্ট ব্যালেন্সে যোগ হয়েছে (নগদ, ট্রেডিং বা উত্তোলনের জন্য প্রযোজ্য)।',
    },
    rebate_paid: {
      title: 'রিবেট জমা হয়েছে',
      body: 'রিবেট জমা হয়েছে: {{rebateAmount}} (এই সপ্তাহের {{validOrders}}টি বৈধ ট্রেড থেকে) আপনার অ্যাকাউন্টে যোগ হয়েছে।',
    },
    rebate_reversed: {
      title: 'রিবেট সমন্বয়',
      body: 'সমন্বয় বিজ্ঞপ্তি: {{period}} সময়ের {{rebateAmount}} রিবেট ফেরত নেওয়া হয়েছে। বিস্তারিত জানতে রিবেট পেজ দেখুন।',
    },
    rebate_rejected: {
      title: 'রিবেট অনুমোদিত হয়নি',
      body: 'এই সপ্তাহের রিবেট অনুমোদিত হয়নি: {{reason}}। প্রশ্ন থাকলে সাপোর্টে যোগাযোগ করুন।',
    },
    checkin_month_started: {
      title: 'চেক-ইন চ্যালেঞ্জ শুরু',
      body: '{{month}} মাসের ট্রেডিং চেক-ইন চ্যালেঞ্জ শুরু হয়েছে! চেক-ইন করতে ট্রেড করুন এবং সর্বোচ্চ {{rewardAmount}} পান।',
    },
    checkin_weekly_reminder: {
      title: 'চেক-ইন রিমাইন্ডার',
      body: 'চেক-ইন রিমাইন্ডার: এই মাসে {{checkedCount}} দিন চেক-ইন হয়েছে। পুরস্কার পেতে ট্রেড চালিয়ে যান!',
    },
    checkin_daily_reminder: {
      title: 'আজ চেক-ইন হয়নি',
      body: 'আজ এখনও চেক-ইন করেননি: চেক-ইনের জন্য ১টি ট্রেড সম্পন্ন করুন। ধারাবাহিকতা ভাঙবেন না!',
    },
    checkin_success: {
      title: 'চেক-ইন সফল',
      body: 'চেক-ইন সফল! এই মাসে {{checkedCount}} দিন — স্তর পুরস্কার আনলক করতে চালিয়ে যান।',
    },
    checkin_reward_claimed: {
      title: 'চেক-ইন পুরস্কার জমা হয়েছে',
      body: 'চেক-ইন পুরস্কার জমা হয়েছে: {{tierName}} ({{rewardAmount}}) আপনার বোনাস ব্যালেন্সে যোগ হয়েছে।',
    },
    kyc_identity_approved: {
      title: 'পরিচয় যাচাই সম্পন্ন',
      body: 'পরিচয় যাচাই অনুমোদিত! সব ট্রেডিং সুবিধা আনলক হয়েছে — এখনই ট্রেডিং শুরু করুন।',
    },
    kyc_identity_rejected: {
      title: 'পরিচয় যাচাই ব্যর্থ',
      body: 'পরিচয় যাচাই ব্যর্থ: {{reason}}। অনুগ্রহ করে সংশোধন করে আবার জমা দিন।',
    },
    kyc_address_approved: {
      title: 'ঠিকানা যাচাই সম্পন্ন',
      body: 'ঠিকানা যাচাই অনুমোদিত। এখন আপনি উইথড্র করতে পারবেন।',
    },
    kyc_address_rejected: {
      title: 'ঠিকানা যাচাই ব্যর্থ',
      body: 'ঠিকানা যাচাই ব্যর্থ: {{reason}}। অনুগ্রহ করে সংশোধন করে আবার জমা দিন।',
    },
    product_new_listed: {
      title: 'নতুন ইন্সট্রুমেন্ট তালিকাভুক্ত',
      body: 'নতুন ইন্সট্রুমেন্ট তালিকাভুক্ত: {{symbolName}} ({{symbol}}) এখন ট্রেডিংয়ের জন্য খোলা!',
    },
    MP_MOMENTUM_CALL: {
      title: '{{testTag}}🚀 {{product}} ১ মিনিটে {{pct}}% লাফিয়ে বেড়েছে!',
      body: 'ক্রেতারা সম্পূর্ণ নিয়ন্ত্রণে — তীব্র গতিবিধি শনাক্ত হয়েছে। এখনই পরের ১ মিনিটের অপশনে ঢুকে ঊর্ধ্বমুখী গতি ধরুন!',
    },
    MP_MOMENTUM_PUT: {
      title: '{{testTag}}⚠ {{product}} ১ মিনিটে {{pct}}% ধসে পড়েছে!',
      body: 'বিক্রেতারা হঠাৎ মূল্যকে জোরে চাপ দিয়েছে — ভারী বিক্রির চাপ শনাক্ত। এখনই পুট অপশন কিনে পতনের সাথে চলুন!',
    },
    MP_STREAK_BULL: {
      title: '{{testTag}}🔥 {{product}} টানা {{n}}টি সবুজ ক্যান্ডেল! প্রবণতা অত্যন্ত শক্তিশালী',
      body: 'একমুখী ঊর্ধ্বমুখী প্রবণতা তৈরি হচ্ছে — গতি অব্যাহত থাকার সম্ভাবনা বেশি। কল অপশনে প্রবণতার সাথে যান এবং লাভ তুলুন।',
    },
    MP_STREAK_BEAR: {
      title: '{{testTag}}📉 {{product}} টানা {{n}}টি লাল ক্যান্ডেল! বিক্রেতাদের দাপট',
      body: 'বিক্রেতারা মূল্যকে চেপে ধরেছে, এখনও তলানি সংকেত নেই। এখনই পুট অপশন প্রস্তুত করুন।',
    },
    MP_FALSE_BREAK_UP: {
      title: '{{testTag}}🎯 বুল ট্র্যাপ! {{product}} ব্রেকআউট ব্যর্থ',
      body: 'সবে {{price}} স্পর্শ করে দ্রুত ফিরে পড়েছে — উপরের প্রতিরোধ অত্যন্ত শক্তিশালী। বিপরীতমুখী প্রবণতা নিশ্চিত, এখনই পুট অপশন কিনুন!',
    },
    MP_FALSE_BREAK_DOWN: {
      title: '{{testTag}}🔄 {{product}} নিম্নমুখী ব্রেকআউট ব্যর্থ, দ্রুত পুনরুদ্ধার!',
      body: 'নিচের সাপোর্ট অত্যন্ত শক্তিশালী, বিক্রির আক্রমণ ব্যর্থ হয়েছে। এখনই কল অপশন কিনে রিবাউন্ড ধরুন!',
    },
    MP_SPREAD: {
      title: '{{testTag}}🚨 {{product}} তারল্য হঠাৎ কমেছে, স্প্রেড অস্বাভাবিকভাবে বেড়েছে!',
      body: 'বিড-আস্ক স্প্রেড হঠাৎ বেড়ে গেছে। বড় ওঠানামা আসন্ন — অর্ডার বুক নিবিড়ভাবে লক্ষ্য রাখুন এবং প্রস্তুত থাকুন।',
    },
  },
  ur: {
    register_welcome: {
      title: 'JPM Trading میں خوش آمدید',
      body: 'نیو بی پروگرام مکمل کریں اور {{bonusAmount}} تک انعام حاصل کریں۔ ابھی شروع کریں!',
    },
    password_changed: {
      title: 'پاس ورڈ تبدیل ہو گیا',
      body: 'آپ کا لاگ اِن پاس ورڈ تبدیل کر دیا گیا ہے۔ اگر یہ تبدیلی آپ نے نہیں کی تو فوراً کسٹمر سپورٹ سے رابطہ کریں۔',
    },
    deposit_approved: {
      title: 'جمع رقم موصول ہو گئی',
      body: 'جمع رقم موصول: {{amount}} آپ کے ریئل اکاؤنٹ میں شامل کر دی گئی ہے۔ ابھی ٹریڈنگ شروع کریں!',
    },
    deposit_rejected: {
      title: 'جمع رقم منظور نہیں ہوئی',
      body: 'آپ کی جمع رقم کی درخواست منظور نہیں ہوئی: {{reason}}۔ اگر کوئی سوال ہو تو کسٹمر سپورٹ سے رابطہ کریں۔',
    },
    withdraw_paid: {
      title: 'نکاسی کامیاب',
      body: 'نکاسی کامیاب: {{amount}} آپ کے پے آؤٹ اکاؤنٹ میں بھیج دی گئی ہے۔',
    },
    withdraw_rejected: {
      title: 'نکاسی منظور نہیں ہوئی',
      body: 'آپ کی نکاسی کی درخواست منظور نہیں ہوئی: {{reason}}۔ رقم آپ کے بیلنس میں واپس کر دی گئی ہے۔',
    },
    trade_opened: {
      title: 'آرڈر کامیاب',
      body: 'آرڈر کامیاب: {{direction}} {{symbol}}، سرمایہ {{amount}}، {{duration}} بعد سیٹلمنٹ ہوگا۔',
    },
    trade_settled_win: {
      title: 'ٹریڈ میں نفع',
      body: 'مبارک ہو! آپ کا {{symbol}} آرڈر {{pnl}} کے نفع کے ساتھ سیٹل ہو گیا اور بیلنس میں شامل کر دیا گیا۔',
    },
    trade_settled_lose: {
      title: 'آرڈر سیٹل ہو گیا',
      body: 'آپ کا {{symbol}} آرڈر {{pnl}} کے ساتھ سیٹل ہو گیا ہے۔ مارکیٹ میں ہمیشہ نئے مواقع موجود رہتے ہیں۔',
    },
    trade_first_real: {
      title: 'پہلی ریئل ٹریڈ مکمل',
      body: 'آپ نے اپنی پہلی ریئل ٹریڈ مکمل کر لی ہے! مزید انعامات حاصل کرنے کے لیے ٹریڈنگ جاری رکھیں۔',
    },
    newbie_weekly_remainder: {
      title: 'نیو بی انعامات منتظر ہیں',
      body: 'نیو بی پروگرام کی یاد دہانی: آپ کے {{remainAmount}} انعامات ابھی وصول کرنے باقی ہیں۔ ٹاسک مکمل کریں اور حاصل کریں!',
    },
    newbie_task_done: {
      title: 'ٹاسک مکمل',
      body: 'ٹاسک مکمل: "{{taskName}}"! {{rewardAmount}} انعام اب وصول کرنے کے لیے تیار ہے۔',
    },
    newbie_reward_claimed: {
      title: 'نیو بی انعام موصول',
      body: 'نیو بی انعام موصول: {{rewardAmount}} آپ کے بونس بیلنس میں شامل کر دیا گیا ہے۔',
    },
    newbie_expiring: {
      title: 'نیو بی پروگرام ختم ہو رہا ہے',
      body: 'آپ کا نیو بی پروگرام {{daysLeft}} دن میں ختم ہو جائے گا۔ وصول نہ کیے گئے {{remainAmount}} انعامات کی مدت ختم ہو جائے گی — ابھی وصول کریں!',
    },
    challenge_intro: {
      title: 'ایڈوانسڈ چیلنج کھل گیا',
      body: 'نیو بی پروگرام مکمل! "ٹریڈنگ چیلنج" اب آپ کے لیے کھل گیا ہے: ٹریڈنگ، جمع رقم اور منافع کے اہداف کے ساتھ ہفتہ وار/ماہانہ 28 ٹاسک — ہر ماہ {{monthlyPool}} USD تک انعام۔ ابھی چیلنج قبول کریں!',
    },
    challenge_task_done: {
      title: 'چیلنج ٹاسک مکمل',
      body: 'ٹریڈنگ چیلنج: "{{taskName}}" حاصل کر لیا! {{rewardAmount}} انعام وصول کرنے کے لیے تیار ہے۔ نوٹ: مدت کے اختتام پر وصول نہ کیے گئے انعامات خود بخود ختم ہو جائیں گے — جلد وصول کریں!',
    },
    challenge_reward_claimed: {
      title: 'چیلنج انعام موصول',
      body: 'چیلنج انعام {{rewardAmount}} آپ کے بونس اکاؤنٹ میں جمع ہو گیا ہے (یہ زیرِ التوا بونس میں شامل ہوگا اور قابلِ نکاسی بیلنس کے شرائط پورا ہونے پر خود بخود کھل جائے گا؛ بونس قابلِ نکاسی نہیں ہے)۔',
    },
    challenge_week_remainder: {
      title: 'اس ہفتے کے چیلنج انعامات منتظر',
      body: 'ٹریڈنگ چیلنج ہفتہ وار رپورٹ: اس ہفتے ابھی {{remainAmount}} انعامات حاصل کیے جا سکتے ہیں۔ وصول نہ کیے گئے انعامات اتوار 24:00 (UTC+8) کے بعد ختم ہو جائیں گے — باقی ٹاسک ابھی مکمل کریں!',
    },
    challenge_month_remainder: {
      title: 'اس ماہ کے چیلنج انعامات منتظر',
      body: 'ٹریڈنگ چیلنج ماہانہ رپورٹ: اس ماہ ابھی {{remainAmount}} انعامات حاصل کیے جا سکتے ہیں۔ ماہ کے اختتام پر وصول نہ کیے گئے انعامات ختم ہو جائیں گے — جاری رکھیں!',
    },
    challenge_period_reset: {
      title: 'چیلنج کا نیا دور شروع',
      body: 'ٹریڈنگ چیلنج کا نیا دور شروع ہو گیا ہے! ہفتہ وار/ماہانہ ٹاسک تازہ کر دیے گئے ہیں — نئے انعامات آپ کا انتظار کر رہے ہیں۔ ابھی دیکھیں!',
    },
    invite_friend_demo_trade: {
      title: 'دوست کی سرگرمی',
      body: 'آپ کے مدعو کردہ دوست {{friendNickname}} نے ڈیمو ٹریڈ مکمل کر لی ہے — دعوتی انعامات کے مزید قریب!',
    },
    invite_friend_deposit: {
      title: 'دوست نے جمع رقم کی',
      body: 'خوشخبری! آپ کے دوست {{friendNickname}} نے پہلی بار رقم جمع کی ہے۔ ابھی دعوتی انعامات دیکھیں۔',
    },
    invite_friend_real_trade: {
      title: 'دوست کی ریئل ٹریڈ',
      body: 'آپ کے دوست {{friendNickname}} نے اس ہفتے ریئل ٹریڈ کی ہے۔ ربیٹ ہر ہفتے جمع ہوتا رہے گا۔',
    },
    invite_reward_claimable: {
      title: 'دعوتی انعام تیار',
      body: 'دعوتی انعام تیار: {{friendNickname}} نے نیا درجہ حاصل کر لیا ہے۔ {{rewardAmount}} آپ کا انتظار کر رہا ہے!',
    },
    invite_reward_claimed: {
      title: 'دعوتی انعام موصول',
      body: 'دعوتی انعام موصول: {{rewardAmount}} (درجہ L{{level}}) آپ کے اکاؤنٹ بیلنس میں شامل کر دیا گیا ہے (نقد، ٹریڈنگ یا واپسی کے لیے دستیاب)۔',
    },
    rebate_paid: {
      title: 'ربیٹ موصول',
      body: 'ربیٹ موصول: {{rebateAmount}} (اس ہفتے کی {{validOrders}} درست ٹریڈز سے) آپ کے اکاؤنٹ میں شامل کر دیا گیا ہے۔',
    },
    rebate_reversed: {
      title: 'ربیٹ ایڈجسٹمنٹ',
      body: 'ایڈجسٹمنٹ نوٹس: {{period}} کی مدت کا ربیٹ {{rebateAmount}} واپس لے لیا گیا ہے۔ تفصیلات کے لیے ربیٹ صفحہ دیکھیں۔',
    },
    rebate_rejected: {
      title: 'ربیٹ منظور نہیں ہوا',
      body: 'اس ہفتے کا ربیٹ منظور نہیں ہوا: {{reason}}۔ اگر کوئی سوال ہو تو کسٹمر سپورٹ سے رابطہ کریں۔',
    },
    checkin_month_started: {
      title: 'چیک اِن چیلنج شروع',
      body: '{{month}} ماہ کا ٹریڈنگ چیک اِن چیلنج شروع ہو گیا ہے! چیک اِن کے لیے ٹریڈ کریں اور {{rewardAmount}} تک حاصل کریں۔',
    },
    checkin_weekly_reminder: {
      title: 'چیک اِن یاد دہانی',
      body: 'چیک اِن یاد دہانی: اس ماہ {{checkedCount}} دن چیک اِن ہو چکا ہے۔ انعامات حاصل کرنے کے لیے ٹریڈنگ جاری رکھیں!',
    },
    checkin_daily_reminder: {
      title: 'آج چیک اِن نہیں ہوا',
      body: 'آج ابھی چیک اِن نہیں کیا: چیک اِن کے لیے 1 ٹریڈ مکمل کریں۔ تسلسل نہ توڑیں!',
    },
    checkin_success: {
      title: 'چیک اِن کامیاب',
      body: 'چیک اِن کامیاب! اس ماہ {{checkedCount}} دن — درجہ انعامات کھولنے کے لیے جاری رکھیں۔',
    },
    checkin_reward_claimed: {
      title: 'چیک اِن انعام موصول',
      body: 'چیک اِن انعام موصول: {{tierName}} ({{rewardAmount}}) آپ کے بونس بیلنس میں شامل کر دیا گیا ہے۔',
    },
    kyc_identity_approved: {
      title: 'شناخت کی تصدیق مکمل',
      body: 'شناخت کی تصدیق منظور ہو گئی! ٹریڈنگ کی تمام سہولیات کھل گئی ہیں — ابھی ٹریڈنگ شروع کریں۔',
    },
    kyc_identity_rejected: {
      title: 'شناخت کی تصدیق ناکام',
      body: 'شناخت کی تصدیق ناکام: {{reason}}۔ براہِ کرم درستگی کے بعد دوبارہ جمع کریں۔',
    },
    kyc_address_approved: {
      title: 'پتے کی تصدیق مکمل',
      body: 'پتے کی تصدیق منظور ہو گئی۔ اب آپ نکاسی کر سکتے ہیں۔',
    },
    kyc_address_rejected: {
      title: 'پتے کی تصدیق ناکام',
      body: 'پتے کی تصدیق ناکام: {{reason}}۔ براہِ کرم درستگی کے بعد دوبارہ جمع کریں۔',
    },
    product_new_listed: {
      title: 'نیا انسٹرومنٹ شامل',
      body: 'نیا انسٹرومنٹ شامل: {{symbolName}} ({{symbol}}) اب ٹریڈنگ کے لیے دستیاب ہے!',
    },
    MP_MOMENTUM_CALL: {
      title: '{{testTag}}🚀 {{product}} 1 منٹ میں {{pct}}% تیزی سے اُچھل گیا!',
      body: 'خریدار مکمل کنٹرول میں ہیں — تیز حرکت ریکارڈ ہوئی ہے۔ اگلے 1 منٹ کے آپشن میں داخل ہو کر تیزی کا فائدہ اٹھائیں!',
    },
    MP_MOMENTUM_PUT: {
      title: '{{testTag}}⚠ {{product}} 1 منٹ میں {{pct}}% گر گیا!',
      body: 'بیچنے والوں نے اچانک قیمت پر شدید دباؤ ڈالا — بھاری فروخت کا دباؤ ریکارڈ ہوا۔ ابھی پُٹ آپشن خریدیں اور گراوٹ کے ساتھ چلیں!',
    },
    MP_STREAK_BULL: {
      title: '{{testTag}}🔥 {{product}} مسلسل {{n}} سبز کینڈلز! رجحان انتہائی مضبوط',
      body: 'یک طرفہ صعودی رجحان بن رہا ہے — رفتار جاری رہنے کا امکان زیادہ ہے۔ کال آپشن میں رجحان کے ساتھ چلیں اور نفع حاصل کریں۔',
    },
    MP_STREAK_BEAR: {
      title: '{{testTag}}📉 {{product}} مسلسل {{n}} سرخ کینڈلز! بیچنے والوں کا غلبہ',
      body: 'بیچنے والوں نے قیمت کو دبا دیا ہے اور ابھی تک تہہ کا کوئی اشارہ نہیں۔ ابھی پُٹ آپشن تیار کریں۔',
    },
    MP_FALSE_BREAK_UP: {
      title: '{{testTag}}🎯 بُل ٹریپ! {{product}} کی بریک آؤٹ ناکام',
      body: 'ابھی {{price}} کو چھو کر فوراً واپس گر گیا — اوپر کی مزاحمت انتہائی مضبوط ہے۔ الٹ پلٹ کا رجحان قائم، ابھی پُٹ آپشن خریدیں!',
    },
    MP_FALSE_BREAK_DOWN: {
      title: '{{testTag}}🔄 {{product}} کی نیچے کی بریک آؤٹ ناکام، فوری بحالی!',
      body: 'نیچے کی سپورٹ انتہائی مضبوط ہے اور فروخت کا حملہ ناکام ہو گیا۔ ابھی کال آپشن خرید کر بحالی کا فائدہ اٹھائیں!',
    },
    MP_SPREAD: {
      title: '{{testTag}}🚨 {{product}} کی لیکویڈیٹی اچانک کم، اسپریڈ غیر معمولی طور پر وسیع!',
      body: 'خرید و فروخت کا اسپریڈ اچانک بڑھ گیا ہے۔ شدید اتار چڑھاؤ کا امکان ہے — آرڈر بُک پر گہری نظر رکھیں اور تیار رہیں۔',
    },
  },
};
