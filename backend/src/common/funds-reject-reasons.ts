/**
 * 资金类审核（入金 / 出金 / 返佣）拒绝原因字典：
 * - key 即 zh-CN 文案（与 APP i18n「中文文案即 key」约定一致），落库 remark / rejectReason 与推送 {reason} 变量同源
 * - i18n 提供推送模板 varsI18n 所需的 zh-CN / vi / en / ar 多语文案（与推送模板语言覆盖一致）
 * - admin 下拉选项与 APP 翻译 key 均以本字典为准（admin 侧为中文文案常量镜像）
 */

import type { KycRejectReasonDef } from './kyc-reject-reasons';

/** 入金审核拒绝原因 */
export const DEPOSIT_REJECT_REASONS: KycRejectReasonDef[] = [
  {
    key: '未查询到您的入金到账记录，请确认转账已完成后再提交',
    i18n: {
      'zh-CN': '未查询到您的入金到账记录，请确认转账已完成后再提交',
      vi: 'Không tìm thấy bản ghi tiền gửi đã đến tài khoản của bạn. Vui lòng xác nhận chuyển khoản đã hoàn tất rồi thử lại.',
      en: 'No incoming deposit record was found. Please confirm the transfer has completed and try again.',
      ar: 'لم يتم العثور على سجل إيداع وارد. يرجى التأكد من اكتمال التحويل ثم إعادة المحاولة.',
      tr: 'Gelen para yatırma kaydı bulunamadı. Lütfen transferin tamamlandığını doğrulayıp tekrar deneyin.',
      ru: 'Мы не нашли запись о зачислении депозита. Пожалуйста, убедитесь, что перевод завершён, и попробуйте снова.',
      hi: 'आपकी डिपॉज़िट की एंट्री नहीं मिली। कृपया पुष्टि करें कि ट्रांसफर पूरा हो गया है, फिर दोबारा सबमिट करें।',
      ko: '입금 도착 기록을 확인할 수 없습니다. 송금이 완료되었는지 확인하신 후 다시 제출해 주시기 바랍니다.',
      ja: 'ご入金の着金記録が確認できません。振込が完了していることをご確認のうえ、もう一度提出してください。',
      bn: 'আপনার জমার কোনো রেকর্ড পাওয়া যায়নি। ট্রান্সফার সম্পন্ন হয়েছে কিনা নিশ্চিত করে আবার জমা দিন।',
      ur: 'آپ کی جمع کی کوئی ریکارڈ نہیں ملی۔ براہِ کرم تصدیق کریں کہ ٹرانسفر مکمل ہو چکا ہے، پھر دوبارہ جمع کریں۔',
    },
  },
  {
    key: '入金金额与实际到账金额不一致',
    i18n: {
      'zh-CN': '入金金额与实际到账金额不一致',
      vi: 'Số tiền gửi không khớp với số tiền thực tế đã nhận.',
      en: 'The deposit amount does not match the actual amount received.',
      ar: 'مبلغ الإيداع لا يطابق المبلغ الفعلي المستلم.',
      tr: 'Para yatırma tutarı hesaba geçen gerçek tutarla uyuşmuyor.',
      ru: 'Сумма депозита не совпадает с фактически зачисленной суммой.',
      hi: 'डिपॉज़िट राशि खाते में आई वास्तविक राशि से मेल नहीं खाती।',
      ko: '입금 금액이 실제 입금된 금액과 일치하지 않습니다.',
      ja: '入金金額が実際の着金金額と一致しません。',
      bn: 'জমার পরিমাণ প্রকৃত প্রাপ্ত পরিমাণের সঙ্গে মিলছে না।',
      ur: 'جمع کی رقم موصول شدہ اصل رقم سے مطابقت نہیں رکھتی۔',
    },
  },
  {
    key: '转账凭证模糊或关键信息不完整，无法核对',
    i18n: {
      'zh-CN': '转账凭证模糊或关键信息不完整，无法核对',
      vi: 'Phiếu chuyển khoản bị mờ hoặc thiếu thông tin quan trọng, không thể đối chiếu.',
      en: 'The transfer voucher is blurry or missing key information and cannot be verified.',
      ar: 'إشعار التحويل غير واضح أو تنقصه معلومات أساسية، ولا يمكن التحقق منه.',
      tr: 'Transfer dekontu bulanık veya önemli bilgiler eksik; doğrulanamıyor.',
      ru: 'Платёжное поручение размытое или в нём не хватает ключевой информации — проверить невозможно.',
      hi: 'ट्रांसफर वाउचर धुंधला है या उसमें ज़रूरी जानकारी अधूरी है, जांच नहीं की जा सकती।',
      ko: '이체 증빙이 흐리거나 핵심 정보가 불완전하여 확인할 수 없습니다.',
      ja: '振込証明の画像がぼやけている、または重要事項が不完全なため確認できません。',
      bn: 'ট্রান্সফারের প্রমাণপত্র অস্পষ্ট বা গুরুত্বপূর্ণ তথ্য অসম্পূর্ণ, যাচাই করা যাচ্ছে না।',
      ur: 'ٹرانسفر کی رسید دھندلی ہے یا اہم معلومات نامکمل ہیں، تصدیق نہیں ہو سکتی۔',
    },
  },
  {
    key: '转账账户信息与订单不符',
    i18n: {
      'zh-CN': '转账账户信息与订单不符',
      vi: 'Thông tin tài khoản chuyển khoản không khớp với đơn hàng.',
      en: 'The transfer account information does not match the order.',
      ar: 'معلومات حساب التحويل لا تطابق الطلب.',
      tr: 'Transfer hesap bilgileri emirle uyuşmuyor.',
      ru: 'Данные счёта для перевода не совпадают с заказом.',
      hi: 'ट्रांसफर खाते की जानकारी ऑर्डर से मेल नहीं खाती।',
      ko: '이체 계좌 정보가 주문 내용과 일치하지 않습니다.',
      ja: '振込元口座の情報がご注文の内容と一致しません。',
      bn: 'ট্রান্সফার অ্যাকাউন্টের তথ্য অর্ডারের সঙ্গে মিলছে না।',
      ur: 'ٹرانسفر اکاؤنٹ کی معلومات آرڈر سے مطابقت نہیں رکھتیں۔',
    },
  },
  {
    key: '疑似重复提交同一笔转账凭证',
    i18n: {
      'zh-CN': '疑似重复提交同一笔转账凭证',
      vi: 'Nghi ngờ gửi trùng lặp cùng một phiếu chuyển khoản.',
      en: 'The same transfer voucher appears to have been submitted more than once.',
      ar: 'يبدو أن إشعار التحويل نفسه تم إرساله أكثر من مرة.',
      tr: 'Aynı transfer dekontunun birden fazla kez gönderildiği anlaşılıyor.',
      ru: 'Похоже, одно и то же платёжное поручение было отправлено повторно.',
      hi: 'लगता है कि एक ही ट्रांसफर वाउचर दोबारा सबमिट किया गया है।',
      ko: '동일한 이체 증빙이 중복 제출된 것으로 보입니다.',
      ja: '同じ振込証明が重複して提出された可能性があります。',
      bn: 'একই ট্রান্সফার প্রমাণপত্র সম্ভবত একাধিকবার জমা দেওয়া হয়েছে।',
      ur: 'ایک ہی ٹرانسفر رسید ممکنہ طور پر بار بار جمع کی گئی ہے۔',
    },
  },
  {
    key: '其他原因，请联系在线客服咨询详情',
    i18n: {
      'zh-CN': '其他原因，请联系在线客服咨询详情',
      vi: 'Lý do khác, vui lòng liên hệ chăm sóc khách hàng trực tuyến để biết chi tiết.',
      en: 'For other reasons, please contact online customer service for details.',
      ar: 'لأسباب أخرى، يرجى التواصل مع خدمة العملاء عبر الإنترنت لمعرفة التفاصيل.',
      tr: 'Diğer nedenler için ayrıntılı bilgi almak üzere lütfen online müşteri hizmetleriyle iletişime geçin.',
      ru: 'По всем остальным вопросам, пожалуйста, обратитесь в онлайн-службу поддержки за подробностями.',
      hi: 'अन्य कारणों के लिए, कृपया विवरण के लिए ऑनलाइन सपोर्ट से संपर्क करें।',
      ko: '기타 사유입니다. 자세한 내용은 온라인 고객센터에 문의해 주시기 바랍니다.',
      ja: 'その他の理由です。詳細はオンラインカスタマーサポートまでお問い合わせください。',
      bn: 'অন্যান্য কারণে। বিস্তারিত জানতে অনুগ্রহ করে অনলাইন কাস্টমার সাপোর্টের সঙ্গে যোগাযোগ করুন।',
      ur: 'دیگر وجوہات۔ تفصیلات کے لیے براہِ کرم آن لائن کسٹمر سپورٹ سے رابطہ کریں۔',
    },
  },
];

/** 出金审核拒绝原因 */
export const WITHDRAWAL_REJECT_REASONS: KycRejectReasonDef[] = [
  {
    key: '收款账户姓名与实名认证信息不一致',
    i18n: {
      'zh-CN': '收款账户姓名与实名认证信息不一致',
      vi: 'Tên trên tài khoản nhận tiền không khớp với thông tin xác thực danh tính.',
      en: 'The name on the receiving account does not match your verified identity information.',
      ar: 'الاسم على حساب الاستلام لا يطابق معلومات التحقق من الهوية الخاصة بحضرتك.',
      tr: 'Alıcı hesaptaki isim, doğrulanmış kimlik bilgilerinizle uyuşmuyor.',
      ru: 'Имя на счёте получателя не совпадает с данными верификации личности.',
      hi: 'प्राप्तकर्ता खाते का नाम आपकी KYC जानकारी से मेल नहीं खाता।',
      ko: '수취 계좌의 예금주 이름이 실명 인증 정보와 일치하지 않습니다.',
      ja: '受取口座の名義が本人確認情報と一致しません。',
      bn: 'প্রাপ্তি অ্যাকাউন্টের নাম আপনার KYC তথ্যের সঙ্গে মিলছে না।',
      ur: 'وصولی اکاؤنٹ کا نام آپ کی KYC معلومات سے مطابقت نہیں رکھتا۔',
    },
  },
  {
    key: '收款账户信息有误，请核对后重新提交',
    i18n: {
      'zh-CN': '收款账户信息有误，请核对后重新提交',
      vi: 'Thông tin tài khoản nhận tiền có sai sót. Vui lòng kiểm tra và gửi lại.',
      en: 'The receiving account information is incorrect. Please verify and resubmit.',
      ar: 'معلومات حساب الاستلام غير صحيحة. يرجى التحقق وإعادة الإرسال.',
      tr: 'Alıcı hesap bilgileri hatalı. Lütfen kontrol edip yeniden gönderin.',
      ru: 'Данные счёта получателя указаны неверно. Проверьте и отправьте повторно.',
      hi: 'प्राप्तकर्ता खाते की जानकारी गलत है। कृपया जांच कर दोबारा सबमिट करें।',
      ko: '수취 계좌 정보가 올바르지 않습니다. 확인 후 다시 제출해 주시기 바랍니다.',
      ja: '受取口座の情報に誤りがあります。ご確認のうえ、もう一度提出してください。',
      bn: 'প্রাপ্তি অ্যাকাউন্টের তথ্য ভুল। অনুগ্রহ করে যাচাই করে আবার জমা দিন।',
      ur: 'وصولی اکاؤنٹ کی معلومات غلط ہیں۔ براہِ کرم جانچ کر کے دوبارہ جمع کریں۔',
    },
  },
  {
    key: '账户存在异常交易，暂时无法出金，请联系在线客服',
    i18n: {
      'zh-CN': '账户存在异常交易，暂时无法出金，请联系在线客服',
      vi: 'Tài khoản có giao dịch bất thường, tạm thời không thể rút tiền. Vui lòng liên hệ chăm sóc khách hàng.',
      en: 'Abnormal transactions were detected on your account; withdrawals are temporarily unavailable. Please contact customer service.',
      ar: 'تم رصد معاملات غير طبيعية على حساب حضرتك؛ السحب غير متاح مؤقتاً. يرجى التواصل مع خدمة العملاء.',
      tr: 'Hesabınızda anormal işlemler tespit edildi; para çekme geçici olarak kullanılamıyor. Lütfen müşteri hizmetleriyle iletişime geçin.',
      ru: 'На счёте обнаружены подозрительные операции, вывод средств временно недоступен. Обратитесь в службу поддержки.',
      hi: 'खाते पर असामान्य लेनदेन पाए गए हैं; विदड्रॉ (निकासी) फ़िलहाल उपलब्ध नहीं है। कृपया सपोर्ट से संपर्क करें।',
      ko: '계정에서 비정상 거래가 감지되어 일시적으로 출금할 수 없습니다. 온라인 고객센터에 문의해 주시기 바랍니다.',
      ja: '口座に異常な取引が検出されたため、一時的に出金できません。オンラインカスタマーサポートまでお問い合わせください。',
      bn: 'অ্যাকাউন্টে অস্বাভাবিক লেনদেন পাওয়া গেছে, তাই সাময়িকভাবে উত্তোলন করা যাচ্ছে না। অনুগ্রহ করে কাস্টমার সাপোর্টের সঙ্গে যোগাযোগ করুন।',
      ur: 'اکاؤنٹ میں غیر معمولی لین دین پایا گیا ہے، اس لیے عارضی طور پر نکاسی ممکن نہیں۔ براہِ کرم کسٹمر سپورٹ سے رابطہ کریں۔',
    },
  },
  {
    key: '请先完成身份认证与地址认证后再申请出金',
    i18n: {
      'zh-CN': '请先完成身份认证与地址认证后再申请出金',
      vi: 'Vui lòng hoàn tất xác thực danh tính và địa chỉ trước khi rút tiền.',
      en: 'Please complete identity and address verification before requesting a withdrawal.',
      ar: 'يرجى إكمال التحقق من الهوية والتحقق من العنوان قبل طلب السحب.',
      tr: 'Para çekme talebi oluşturmadan önce lütfen kimlik ve adres doğrulamasını tamamlayın.',
      ru: 'Прежде чем подавать заявку на вывод средств, завершите верификацию личности и адреса.',
      hi: 'विदड्रॉ का अनुरोध करने से पहले कृपया आइडेंटिटी और एड्रेस वेरिफिकेशन पूरा करें।',
      ko: '출금을 신청하기 전에 신분 인증과 주소 인증을 먼저 완료해 주시기 바랍니다.',
      ja: '出金をご申請いただく前に、本人確認と住所確認を完了してください。',
      bn: 'উত্তোলনের আবেদন করার আগে অনুগ্রহ করে KYC ও ঠিকানা যাচাই সম্পন্ন করুন।',
      ur: 'نکاسی کی درخواست سے پہلے براہِ کرم KYC اور پتے کی تصدیق مکمل کریں۔',
    },
  },
  {
    key: '其他原因，请联系在线客服咨询详情',
    i18n: {
      'zh-CN': '其他原因，请联系在线客服咨询详情',
      vi: 'Lý do khác, vui lòng liên hệ chăm sóc khách hàng trực tuyến để biết chi tiết.',
      en: 'For other reasons, please contact online customer service for details.',
      ar: 'لأسباب أخرى، يرجى التواصل مع خدمة العملاء عبر الإنترنت لمعرفة التفاصيل.',
      tr: 'Diğer nedenler için ayrıntılı bilgi almak üzere lütfen online müşteri hizmetleriyle iletişime geçin.',
      ru: 'По всем остальным вопросам, пожалуйста, обратитесь в онлайн-службу поддержки за подробностями.',
      hi: 'अन्य कारणों के लिए, कृपया विवरण के लिए ऑनलाइन सपोर्ट से संपर्क करें।',
      ko: '기타 사유입니다. 자세한 내용은 온라인 고객센터에 문의해 주시기 바랍니다.',
      ja: 'その他の理由です。詳細はオンラインカスタマーサポートまでお問い合わせください。',
      bn: 'অন্যান্য কারণে। বিস্তারিত জানতে অনুগ্রহ করে অনলাইন কাস্টমার সাপোর্টের সঙ্গে যোগাযোগ করুন।',
      ur: 'دیگر وجوہات۔ تفصیلات کے لیے براہِ کرم آن لائن کسٹمر سپورٹ سے رابطہ کریں۔',
    },
  },
];

/** 返佣结算审核拒绝原因 */
export const REBATE_REJECT_REASONS: KycRejectReasonDef[] = [
  {
    key: '存在无效或违规交易，相关订单不计入返佣',
    i18n: {
      'zh-CN': '存在无效或违规交易，相关订单不计入返佣',
      vi: 'Tồn tại giao dịch không hợp lệ hoặc vi phạm, các đơn hàng liên quan không tính hoa hồng.',
      en: 'Invalid or violating transactions exist; the related orders are not eligible for rebate.',
      ar: 'توجد معاملات غير صالحة أو مخالفة؛ والأوامر ذات الصلة غير مؤهلة للعمولة.',
      tr: 'Geçersiz veya ihlalli işlemler mevcut; ilgili emirler komisyon iadesine dahil edilmez.',
      ru: 'Обнаружены недействительные или нарушающие правила сделки; связанные ордера не участвуют в кэшбэке.',
      hi: 'अमान्य या नियम-विरोधी लेनदेन मौजूद हैं; संबंधित ऑर्डर रिबेट के लिए पात्र नहीं हैं।',
      ko: '무효 또는 규정 위반 거래가 있어 해당 주문은 리베이트 산정에서 제외됩니다.',
      ja: '無効または規約違反の取引があるため、該当する注文はリベートの対象外となります。',
      bn: 'অবৈধ বা নিয়মবিরোধী লেনদেন রয়েছে; সংশ্লিষ্ট অর্ডার রিবেটের অন্তর্ভুক্ত হবে না।',
      ur: 'غلط یا قواعد کے خلاف لین دین موجود ہیں؛ متعلقہ آرڈرز ربیٹ میں شامل نہیں ہوں گے۔',
    },
  },
  {
    key: '本期返佣数据核算异常，需重新核算后再结算',
    i18n: {
      'zh-CN': '本期返佣数据核算异常，需重新核算后再结算',
      vi: 'Dữ liệu tính hoa hồng kỳ này có bất thường, cần tính toán lại trước khi kết toán.',
      en: 'The rebate data for this period is abnormal and needs recalculation before settlement.',
      ar: 'بيانات العمولة لهذه الفترة غير طبيعية وتحتاج إلى إعادة حساب قبل التسوية.',
      tr: "Bu dönemin komisyon iadesi verilerinde anormallik var; sonuçlandırmadan önce yeniden hesaplanması gerekiyor.",
      ru: 'Данные кэшбэка за этот период содержат расхождения, требуется перерасчёт перед выплатой.',
      hi: 'इस अवधि के रिबेट डेटा में विसंगति है; निपटान से पहले दोबारा गणना की ज़रूरत है।',
      ko: '이번 기간 리베이트 데이터 정산에 이상이 있어 재계산 후 정산해야 합니다.',
      ja: '今期のリベートデータの計算に異常があるため、再計算のうえ精算いたします。',
      bn: 'এই সময়ের রিবেট ডেটা গণনায় অস্বাভাবিকতা রয়েছে; সেটেলমেন্টের আগে পুনরায় গণনা প্রয়োজন।',
      ur: 'اس دورانیے کے ربیٹ ڈیٹا کی گنتی میں غیر معمولی صورتحال ہے؛ سیٹلمنٹ سے پہلے دوبارہ گنتی ضروری ہے۔',
    },
  },
  {
    key: '账户存在刷单等违规行为，本期返佣不予发放',
    i18n: {
      'zh-CN': '账户存在刷单等违规行为，本期返佣不予发放',
      vi: 'Tài khoản có hành vi vi phạm như spam giao dịch, hoa hồng kỳ này sẽ không được phát.',
      en: 'Violations such as wash trading were detected; the rebate for this period will not be paid.',
      ar: 'تم رصد مخالفات مثل التداول الوهمي؛ ولن يتم صرف عمولة هذه الفترة.',
      tr: 'Sahte işlem gibi ihlaller tespit edildi; bu dönemdeki komisyon iadesi ödenmeyecektir.',
      ru: 'Обнаружены нарушения (например, фиктивные сделки); кэшбэк за этот период не будет начислен.',
      hi: 'खाते पर नकली ट्रेडिंग जैसे उल्लंघन पाए गए हैं; इस अवधि का रिबेट नहीं दिया जाएगा।',
      ko: '계정에서 허위 거래 등 위반 행위가 감지되어 이번 기간 리베이트는 지급되지 않습니다.',
      ja: '口座に不正な取引などの違反行為が確認されたため、今期のリベートはお支払いいたしません。',
      bn: 'অ্যাকাউন্টে ভুয়া লেনদেনসহ নিয়মবিরোধী কার্যকলাপ পাওয়া গেছে; এই সময়ের রিবেট প্রদান করা হবে না।',
      ur: 'اکاؤنٹ میں مصنوعی لین دین سمیت قواعد کے خلاف کارروائی پائی گئی ہے؛ اس دورانیے کا ربیٹ جاری نہیں کیا جائے گا۔',
    },
  },
  {
    key: '其他原因，请联系在线客服咨询详情',
    i18n: {
      'zh-CN': '其他原因，请联系在线客服咨询详情',
      vi: 'Lý do khác, vui lòng liên hệ chăm sóc khách hàng trực tuyến để biết chi tiết.',
      en: 'For other reasons, please contact online customer service for details.',
      ar: 'لأسباب أخرى، يرجى التواصل مع خدمة العملاء عبر الإنترنت لمعرفة التفاصيل.',
      tr: 'Diğer nedenler için ayrıntılı bilgi almak üzere lütfen online müşteri hizmetleriyle iletişime geçin.',
      ru: 'По всем остальным вопросам, пожалуйста, обратитесь в онлайн-службу поддержки за подробностями.',
      hi: 'अन्य कारणों के लिए, कृपया विवरण के लिए ऑनलाइन सपोर्ट से संपर्क करें।',
      ko: '기타 사유입니다. 자세한 내용은 온라인 고객센터에 문의해 주시기 바랍니다.',
      ja: 'その他の理由です。詳細はオンラインカスタマーサポートまでお問い合わせください。',
      bn: 'অন্যান্য কারণে। বিস্তারিত জানতে অনুগ্রহ করে অনলাইন কাস্টমার সাপোর্টের সঙ্গে যোগাযোগ করুন।',
      ur: 'دیگر وجوہات۔ تفصیلات کے لیے براہِ کرم آن لائن کسٹمر سپورٹ سے رابطہ کریں۔',
    },
  },
];

export const DEPOSIT_REJECT_REASON_KEYS = new Set(DEPOSIT_REJECT_REASONS.map((item) => item.key));
export const WITHDRAWAL_REJECT_REASON_KEYS = new Set(WITHDRAWAL_REJECT_REASONS.map((item) => item.key));
export const REBATE_REJECT_REASON_KEYS = new Set(REBATE_REJECT_REASONS.map((item) => item.key));

export function findDepositRejectReason(key?: string | null): KycRejectReasonDef | null {
  return DEPOSIT_REJECT_REASONS.find((item) => item.key === key) ?? null;
}

export function findWithdrawalRejectReason(key?: string | null): KycRejectReasonDef | null {
  return WITHDRAWAL_REJECT_REASONS.find((item) => item.key === key) ?? null;
}

export function findRebateRejectReason(key?: string | null): KycRejectReasonDef | null {
  return REBATE_REJECT_REASONS.find((item) => item.key === key) ?? null;
}
