/**
 * KYC（身份认证 / 地址认证）审核拒绝原因字典：
 * - key 即 zh-CN 文案（与 APP i18n「中文文案即 key」约定一致），落库 kycRemark / addressRemark 与推送 {reason} 变量同源
 * - i18n 提供推送模板 varsI18n 所需的 zh-CN / vi / en / ar 多语文案（与推送模板语言覆盖一致）
 * - admin 下拉选项与 APP 翻译 key 均以本字典为准（admin 侧为中文文案常量镜像）
 */

export interface KycRejectReasonDef {
  /** 拒绝原因 key = zh-CN 文案（落库与 APP 翻译 key） */
  key: string;
  /** 推送模板多语言变量文案 */
  i18n: Record<'zh-CN' | 'vi' | 'en' | 'ar' | 'tr' | 'ru' | 'hi' | 'ko' | 'ja' | 'bn' | 'ur', string>;
}

/** 身份认证审核拒绝原因 */
export const KYC_IDENTITY_REJECT_REASONS: KycRejectReasonDef[] = [
  {
    key: '证件照片模糊、反光或被遮挡，请重新上传',
    i18n: {
      'zh-CN': '证件照片模糊、反光或被遮挡，请重新上传',
      vi: 'Ảnh giấy tờ tùy thân bị mờ, chói sáng hoặc bị che khuất. Vui lòng tải lên lại.',
      en: 'The ID photo is blurry, glared, or obstructed. Please re-upload.',
      ar: 'صورة الهوية غير واضحة أو بها انعكاس ضوء أو محجوبة. يرجى إعادة الرفع.',
      tr: 'Kimlik fotoğrafı bulanık, parlamalı veya kapalı. Lütfen yeniden yükleyin.',
      ru: 'Фото документа размытое, с бликами или перекрыто. Пожалуйста, загрузите заново.',
      hi: 'आईडी फोटो धुंधली है, चमक रही है या ढकी हुई है। कृपया दोबारा अपलोड करें।',
      ko: '신분증 사진이 흐리거나 빛 반사가 있거나 일부가 가려져 있습니다. 다시 업로드해 주시기 바랍니다.',
      ja: '本人確認書類の画像がぼやけている、反射している、または一部が隠れています。もう一度アップロードしてください。',
      bn: 'আইডির ছবি অস্পষ্ট, আলো প্রতিফলিত বা আংশিক ঢাকা আছে। অনুগ্রহ করে আবার আপলোড করুন।',
      ur: 'شناختی کارڈ کی تصویر دھندلی، چمکدار یا جزوی طور پر ڈھکی ہوئی ہے۔ براہِ کرم دوبارہ اپ لوڈ کریں۔',
    },
  },
  {
    key: '证件信息与您填写的实名信息不一致，请核对后重新提交',
    i18n: {
      'zh-CN': '证件信息与您填写的实名信息不一致，请核对后重新提交',
      vi: 'Thông tin giấy tờ không khớp với thông tin xác thực bạn đã điền. Vui lòng kiểm tra và gửi lại.',
      en: 'The ID details do not match the name information you provided. Please verify and resubmit.',
      ar: 'معلومات الهوية لا تطابق معلومات الاسم التي قدمتها حضرتك. يرجى التحقق وإعادة الإرسال.',
      tr: 'Kimlik bilgileri girdiğiniz isim bilgileriyle uyuşmuyor. Lütfen kontrol edip yeniden gönderin.',
      ru: 'Данные документа не совпадают с указанными вами данными верификации. Проверьте и отправьте повторно.',
      hi: 'आईडी की जानकारी आपके दर्ज की गई KYC जानकारी से मेल नहीं खाती। कृपया जांच कर दोबारा सबमिट करें।',
      ko: '신분증 정보가 입력하신 실명 정보와 일치하지 않습니다. 확인 후 다시 제출해 주시기 바랍니다.',
      ja: '本人確認書類の情報が、ご入力いただいた実名情報と一致しません。ご確認のうえ、もう一度提出してください。',
      bn: 'আইডির তথ্য আপনার দেওয়া নাম-সংক্রান্ত তথ্যের সঙ্গে মিলছে না। অনুগ্রহ করে যাচাই করে আবার জমা দিন।',
      ur: 'شناختی کارڈ کی معلومات آپ کی فراہم کردہ نام کی معلومات سے مطابقت نہیں رکھتیں۔ براہِ کرم جانچ کر کے دوبارہ جمع کریں۔',
    },
  },
  {
    key: '证件已过期，请更换有效证件后重新提交',
    i18n: {
      'zh-CN': '证件已过期，请更换有效证件后重新提交',
      vi: 'Giấy tờ tùy thân đã hết hạn. Vui lòng thay giấy tờ còn hiệu lực và gửi lại.',
      en: 'Your ID has expired. Please submit a valid document.',
      ar: 'انتهت صلاحية وثيقة الهوية الخاصة بحضرتك. يرجى تقديم وثيقة سارية المفعول.',
      tr: 'Kimliğinizin süresi dolmuş. Lütfen geçerli bir belgeyle yeniden gönderin.',
      ru: 'Срок действия документа истёк. Пожалуйста, отправьте действующий документ.',
      hi: 'आपका आईडी दस्तावेज़ समाप्त हो गया है। कृपया वैध दस्तावेज़ अपलोड करके दोबारा सबमिट करें।',
      ko: '신분증의 유효 기간이 만료되었습니다. 유효한 신분증으로 교체한 후 다시 제출해 주시기 바랍니다.',
      ja: '本人確認書類の有効期限が切れています。有効な書類に変更してから、もう一度提出してください。',
      bn: 'আইডির মেয়াদ শেষ হয়ে গেছে। অনুগ্রহ করে বৈধ আইডি দিয়ে আবার জমা দিন।',
      ur: 'شناختی کارڈ کی مدت ختم ہو چکی ہے۔ براہِ کرم درست شناختی کارڈ کے ساتھ دوبارہ جمع کریں۔',
    },
  },
  {
    key: '证件照片不完整，请拍摄证件全部边角后重新上传',
    i18n: {
      'zh-CN': '证件照片不完整，请拍摄证件全部边角后重新上传',
      vi: 'Ảnh giấy tờ chưa đầy đủ. Vui lòng chụp đủ cả bốn góc giấy tờ rồi tải lên lại.',
      en: 'The ID photo is incomplete. Please capture all four corners of the document and re-upload.',
      ar: 'صورة الهوية غير مكتملة. يرجى تصوير جميع زوايا الوثيقة الأربع وإعادة الرفع.',
      tr: 'Kimlik fotoğrafı eksik. Lütfen belgenin dört köşesinin tamamını çekip yeniden yükleyin.',
      ru: 'Фото документа неполное. Пожалуйста, сфотографируйте все четыре угла документа и загрузите заново.',
      hi: 'आईडी फोटो अधूरी है। कृपया दस्तावेज़ के चारों कोने कैप्चर करके दोबारा अपलोड करें।',
      ko: '신분증 사진이 일부 잘려 있습니다. 신분증의 네 모서리를 모두 촬영한 후 다시 업로드해 주시기 바랍니다.',
      ja: '本人確認書類の画像が不完全です。書類の四隅をすべて撮影してから、もう一度アップロードしてください。',
      bn: 'আইডির ছবি অসম্পূর্ণ। অনুগ্রহ করে আইডির চারটি কোণসহ সম্পূর্ণ ছবি তুলে আবার আপলোড করুন।',
      ur: 'شناختی کارڈ کی تصویر نامکمل ہے۔ براہِ کرم کارڈ کے چاروں کونے شامل کر کے دوبارہ تصویر لیں اور اپ لوڈ کریں۔',
    },
  },
  {
    key: '证件疑似经过伪造或翻拍，无法通过审核',
    i18n: {
      'zh-CN': '证件疑似经过伪造或翻拍，无法通过审核',
      vi: 'Giấy tờ nghi ngờ bị giả mạo hoặc chụp lại, không thể được duyệt.',
      en: 'The document appears to be forged or a re-photographed copy and cannot be approved.',
      ar: 'يبدو أن الوثيقة مزورة أو صورة معاد تصويرها، ولا يمكن الموافقة عليها.',
      tr: 'Belge sahte veya yeniden çekilmiş bir kopya gibi görünüyor ve onaylanamıyor.',
      ru: 'Документ выглядит подделанным или переснятым и не может быть одобрен.',
      hi: 'दस्तावेज़ नकली या दोबारा खींचा गया प्रतीत होता है और स्वीकृत नहीं किया जा सकता।',
      ko: '신분증이 위조되었거나 재촬영된 것으로 보여 심사를 통과할 수 없습니다.',
      ja: '本人確認書類が偽造または再撮影された可能性があるため、審査を通過できません。',
      bn: 'আইডিটি সম্ভবত জাল বা পুনরায় তোলা ছবি, তাই যাচাই করা যাচ্ছে না।',
      ur: 'شناختی کارڈ ممکنہ طور پر جعلی یا دوبارہ تصویر شدہ ہے، اس لیے تصدیق نہیں ہو سکتی۔',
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

/** 地址认证审核拒绝原因 */
export const KYC_ADDRESS_REJECT_REASONS: KycRejectReasonDef[] = [
  {
    key: '地址证明文件非近 3 个月内开具，请重新上传',
    i18n: {
      'zh-CN': '地址证明文件非近 3 个月内开具，请重新上传',
      vi: 'Giấy tờ xác minh địa chỉ không được cấp trong vòng 3 tháng gần nhất. Vui lòng tải lên lại.',
      en: 'The proof of address was not issued within the last 3 months. Please re-upload.',
      ar: 'لم يتم إصدار إثبات العنوان خلال آخر 3 أشهر. يرجى إعادة الرفع.',
      tr: 'Adres kanıtı son 3 ay içinde düzenlenmemiş. Lütfen yeniden yükleyin.',
      ru: 'Подтверждение адреса выдано более 3 месяцев назад. Пожалуйста, загрузите заново.',
      hi: 'एड्रेस प्रूफ पिछले 3 महीनों में जारी नहीं किया गया है। कृपया दोबारा अपलोड करें।',
      ko: '주소 증빙 서류가 최근 3개월 이내에 발급되지 않았습니다. 다시 업로드해 주시기 바랍니다.',
      ja: '住所証明書類が直近3か月以内に発行されたものではありません。もう一度アップロードしてください。',
      bn: 'ঠিকানার প্রমাণপত্রটি গত 3 মাসের মধ্যে ইস্যু করা হয়নি। অনুগ্রহ করে আবার আপলোড করুন।',
      ur: 'پتے کا ثبوت گزشتہ 3 ماہ کے اندر جاری نہیں کیا گیا۔ براہِ کرم دوبارہ اپ لوڈ کریں۔',
    },
  },
  {
    key: '地址证明文件上的姓名与实名认证信息不一致',
    i18n: {
      'zh-CN': '地址证明文件上的姓名与实名认证信息不一致',
      vi: 'Tên trên giấy tờ xác minh địa chỉ không khớp với thông tin xác thực danh tính.',
      en: 'The name on the proof of address does not match your verified identity information.',
      ar: 'الاسم على إثبات العنوان لا يطابق معلومات التحقق من الهوية الخاصة بحضرتك.',
      tr: 'Adres kanıtındaki isim, doğrulanmış kimlik bilgilerinizle uyuşmuyor.',
      ru: 'Имя в подтверждении адреса не совпадает с данными верификации личности.',
      hi: 'एड्रेस प्रूफ पर नाम आपकी KYC जानकारी से मेल नहीं खाता।',
      ko: '주소 증빙 서류의 이름이 실명 인증 정보와 일치하지 않습니다.',
      ja: '住所証明書類の氏名が本人確認情報と一致しません。',
      bn: 'ঠিকানার প্রমাণপত্রে থাকা নাম আপনার KYC তথ্যের সঙ্গে মিলছে না।',
      ur: 'پتے کے ثبوت پر درج نام آپ کی KYC معلومات سے مطابقت نہیں رکھتا۔',
    },
  },
  {
    key: '地址证明照片模糊，无法辨认地址信息，请重新上传',
    i18n: {
      'zh-CN': '地址证明照片模糊，无法辨认地址信息，请重新上传',
      vi: 'Ảnh xác minh địa chỉ bị mờ, không thể đọc được thông tin địa chỉ. Vui lòng tải lên lại.',
      en: 'The proof of address photo is blurry and the address cannot be read. Please re-upload.',
      ar: 'صورة إثبات العنوان غير واضحة ولا يمكن قراءة معلومات العنوان منها. يرجى إعادة الرفع.',
      tr: 'Adres kanıtı fotoğrafı bulanık ve adres bilgisi okunamıyor. Lütfen yeniden yükleyin.',
      ru: 'Фото подтверждения адреса размытое, адрес не читается. Пожалуйста, загрузите заново.',
      hi: 'एड्रेस प्रूफ फोटो धुंधली है, एड्रेस पढ़ा नहीं जा सकता। कृपया दोबारा अपलोड करें।',
      ko: '주소 증빙 사진이 흐려 주소 정보를 확인할 수 없습니다. 다시 업로드해 주시기 바랍니다.',
      ja: '住所証明書類の画像がぼやけており、住所を確認できません。もう一度アップロードしてください。',
      bn: 'ঠিকানার প্রমাণপত্রের ছবি অস্পষ্ট, ঠিকানার তথ্য পড়া যাচ্ছে না। অনুগ্রহ করে আবার আপলোড করুন।',
      ur: 'پتے کے ثبوت کی تصویر دھندلی ہے، پتے کی معلومات پڑھی نہیں جا سکتیں۔ براہِ کرم دوبارہ اپ لوڈ کریں۔',
    },
  },
  {
    key: '地址信息不完整，请确保文件包含完整地址后重新上传',
    i18n: {
      'zh-CN': '地址信息不完整，请确保文件包含完整地址后重新上传',
      vi: 'Thông tin địa chỉ chưa đầy đủ. Vui lòng đảm bảo giấy tờ hiển thị địa chỉ đầy đủ rồi tải lên lại.',
      en: 'The address information is incomplete. Please ensure the document shows the full address and re-upload.',
      ar: 'معلومات العنوان غير مكتملة. يرجى التأكد من أن الوثيقة تُظهر العنوان كاملاً وإعادة الرفع.',
      tr: 'Adres bilgisi eksik. Lütfen belgenin tam adresi gösterdiğinden emin olup yeniden yükleyin.',
      ru: 'Адресная информация неполная. Убедитесь, что документ показывает полный адрес, и загрузите заново.',
      hi: 'एड्रेस की जानकारी अधूरी है। कृपया सुनिश्चित करें कि दस्तावेज़ में पूरा एड्रेस दिखे, फिर दोबारा अपलोड करें।',
      ko: '주소 정보가 불완전합니다. 서류에 전체 주소가 포함되었는지 확인한 후 다시 업로드해 주시기 바랍니다.',
      ja: '住所情報が不完全です。書類に住所全体が記載されていることを確認してから、もう一度アップロードしてください。',
      bn: 'ঠিকানার তথ্য অসম্পূর্ণ। নথিতে সম্পূর্ণ ঠিকানা আছে কিনা নিশ্চিত করে আবার আপলোড করুন।',
      ur: 'پتے کی معلومات نامکمل ہیں۔ براہِ کرم یقینی بنائیں کہ دستاویز میں مکمل پتہ موجود ہے، پھر دوبارہ اپ لوڈ کریں۔',
    },
  },
  {
    key: '文件类型不支持，请上传银行账单、水电账单等有效地址证明',
    i18n: {
      'zh-CN': '文件类型不支持，请上传银行账单、水电账单等有效地址证明',
      vi: 'Loại tệp không được hỗ trợ. Vui lòng tải lên giấy tờ xác minh địa chỉ hợp lệ như sao kê ngân hàng, hóa đơn điện nước.',
      en: 'File type not supported. Please upload a valid proof of address such as a bank or utility bill.',
      ar: 'نوع الملف غير مدعوم. يرجى رفع إثبات عنوان صالح مثل كشف حساب بنكي أو فاتورة مرافق.',
      tr: 'Dosya türü desteklenmiyor. Lütfen banka ekstresi veya fatura gibi geçerli bir adres kanıtı yükleyin.',
      ru: 'Тип файла не поддерживается. Загрузите действующее подтверждение адреса: банковскую выписку, счёт за коммунальные услуги и т. п.',
      hi: 'फ़ाइल टाइप सपोर्टेड नहीं है। कृपया बैंक स्टेटमेंट या यूटिलिटी बिल जैसा वैध एड्रेस प्रूफ अपलोड करें।',
      ko: '지원하지 않는 파일 형식입니다. 은행 거래 내역서나 공과금 고지서 등 유효한 주소 증빙 서류를 업로드해 주시기 바랍니다.',
      ja: '対応していないファイル形式です。銀行取引明細書や公共料金の請求書など、有効な住所証明書類をアップロードしてください。',
      bn: 'ফাইলের ধরন সমর্থিত নয়। অনুগ্রহ করে ব্যাংক স্টেটমেন্ট বা ইউটিলিটি বিলের মতো বৈধ ঠিকানার প্রমাণ আপলোড করুন।',
      ur: 'فائل کی قسم معاون نہیں ہے۔ براہِ کرم بینک اسٹیٹمنٹ یا یوٹیلیٹی بل جیسا درست پتے کا ثبوت اپ لوڈ کریں۔',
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

/** 身份认证拒绝原因 key 集合（未选原因时的默认 key = 末项「其他原因」） */
export const KYC_IDENTITY_REJECT_REASON_KEYS = new Set(KYC_IDENTITY_REJECT_REASONS.map((item) => item.key));

/** 地址认证拒绝原因 key 集合 */
export const KYC_ADDRESS_REJECT_REASON_KEYS = new Set(KYC_ADDRESS_REJECT_REASONS.map((item) => item.key));

/** 按 key 查找身份认证拒绝原因定义 */
export function findIdentityRejectReason(key?: string | null): KycRejectReasonDef | null {
  return KYC_IDENTITY_REJECT_REASONS.find((item) => item.key === key) ?? null;
}

/** 按 key 查找地址认证拒绝原因定义 */
export function findAddressRejectReason(key?: string | null): KycRejectReasonDef | null {
  return KYC_ADDRESS_REJECT_REASONS.find((item) => item.key === key) ?? null;
}
