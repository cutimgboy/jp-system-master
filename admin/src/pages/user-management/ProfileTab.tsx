import { useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { apiClient, API_BASE_URL, extractMessage } from '../../utils/api';
import { Button, Modal, StatusBadge, textareaClass } from '../../components/AdminUI';
import { BoolBadge, InfoField, SectionCard } from './shared';
import {
  kycStatusMeta,
  openStepText,
  type MockUser,
} from '../../mock/userManagement';

/** 上传文件为相对路径（/uploads/...）时拼接后端地址 */
const resolveFileUrl = (url?: string | null): string => {
  if (!url) return '';
  if (/^(https?:|data:)/.test(url)) return url;
  return `${API_BASE_URL}${url}`;
};

/** 地址验证审核状态 → 徽章文案与色调 */
const addressStatusMeta = (user: MockUser): { text: string; tone: 'slate' | 'yellow' | 'green' | 'red' } => {
  const p = user.profile;
  if (p.addressSkipped) return { text: '已跳过', tone: 'slate' };
  if (p.addressStatus === 0) return { text: '审核中', tone: 'yellow' };
  if (p.addressStatus === 1) return { text: '已通过', tone: 'green' };
  if (p.addressStatus === 2) return { text: '已拒绝', tone: 'red' };
  if (p.addressProof) return { text: '已提交', tone: 'yellow' };
  return { text: '未提交', tone: 'slate' };
};

function ImageThumb({
  url,
  label,
  onPreview,
}: {
  url: string;
  label: string;
  onPreview: (url: string, label: string) => void;
}) {
  if (!url) {
    return (
      <div className="flex h-20 w-32 flex-col items-center justify-center rounded-md border border-dashed border-slate-300 text-xs text-slate-400">
        <ImageIcon className="mb-1 h-4 w-4" />
        未上传
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onPreview(resolveFileUrl(url), label)}
      className="group relative h-20 w-32 overflow-hidden rounded-md border border-slate-200"
    >
      <img src={resolveFileUrl(url)} alt={label} className="h-full w-full object-cover" />
      <span className="absolute inset-0 hidden items-center justify-center bg-slate-950/40 text-xs text-white group-hover:flex">
        点击放大
      </span>
    </button>
  );
}

export function ProfileTab({
  user,
  onReviewed,
  onToast,
}: {
  user: MockUser;
  /** 审核完成后刷新详情 */
  onReviewed?: () => void;
  onToast?: (message: string, type?: 'success' | 'error' | 'warning') => void;
}) {
  const [preview, setPreview] = useState<{ url: string; label: string } | null>(null);
  // 审核操作弹窗（通过/拒绝 + 拒绝原因）
  const [reviewOpen, setReviewOpen] = useState<'identity' | 'address' | null>(null);
  const [reviewAction, setReviewAction] = useState<'approve' | 'reject'>('approve');
  const [reviewRemark, setReviewRemark] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);

  const p = user.profile;
  const kyc = kycStatusMeta[user.kycStatus];
  const address = addressStatusMeta(user);

  const submitReview = async () => {
    if (!reviewOpen) return;
    if (reviewAction === 'reject' && !reviewRemark.trim()) {
      onToast?.('拒绝时必须填写原因', 'warning');
      return;
    }
    setReviewLoading(true);
    try {
      const response = await apiClient.post(`/admin/users/${user.id}/${reviewOpen}-review`, {
        action: reviewAction,
        remark: reviewRemark.trim() || undefined,
      });
      if (extractMessage(response).includes('失败')) {
        onToast?.(extractMessage(response), 'error');
        return;
      }
      onToast?.(
        reviewOpen === 'identity'
          ? reviewAction === 'approve'
            ? '实名认证已通过'
            : '实名认证已拒绝'
          : reviewAction === 'approve'
            ? '地址验证已通过'
            : '地址验证已拒绝',
        'success',
      );
      setReviewOpen(null);
      onReviewed?.();
    } catch (error) {
      onToast?.(extractMessage(error), 'error');
    } finally {
      setReviewLoading(false);
    }
  };

  const reviewMeta = reviewOpen === 'identity'
    ? { title: '实名认证（KYC）审核' }
    : reviewOpen === 'address'
      ? { title: '地址验证（POA）审核' }
      : null;

  return (
    <div className="space-y-4">
      <SectionCard
        title="实名认证（KYC）"
        extra={
          <div className="flex items-center gap-2">
            <StatusBadge tone={kyc.tone}>{kyc.text}</StatusBadge>
            {user.kycStatus === 0 && (
              <>
                <Button variant="primary" className="h-7 px-2 text-xs" onClick={() => { setReviewAction('approve'); setReviewRemark(''); setReviewOpen('identity'); }}>
                  通过
                </Button>
                <Button variant="danger" className="h-7 px-2 text-xs" onClick={() => { setReviewAction('reject'); setReviewRemark(''); setReviewOpen('identity'); }}>
                  拒绝
                </Button>
              </>
            )}
          </div>
        }
      >
        {user.kycStatus === 0 ? (
          <p className="mb-3 text-xs text-slate-500">用户已提交实名认证资料，等待审核。可前往审核管理 - 身份认证审核处理。</p>
        ) : user.kycStatus === 1 ? (
          <p className="mb-3 text-xs text-slate-500">实名认证已通过，用户可发起出金申请。</p>
        ) : user.kycStatus === 2 ? (
          <p className="mb-3 text-xs text-slate-500">
            实名认证已被拒绝{user.kycRemark ? `：${user.kycRemark}` : ''}，用户可重新上传证件资料。
          </p>
        ) : p.identitySkipped ? (
          <p className="mb-3 text-xs text-slate-500">用户在开户流程中跳过了实名认证，未上传证件资料。</p>
        ) : (
          <p className="mb-3 text-xs text-slate-500">
            {p.idFront || p.idBack || p.selfie ? '用户已添加部分证件资料，尚未提交审核。' : '用户尚未提交实名认证资料。'}
          </p>
        )}
        {/* 跳过实名 → 不展示证件图片；已添加部分资料 → 展示已上传的图片 */}
        {!p.identitySkipped && (
          <div className="flex flex-wrap gap-3">
            <ImageThumb url={p.idFront} label="证件正面" onPreview={(url, label) => setPreview({ url, label })} />
            <ImageThumb url={p.idBack} label="证件反面" onPreview={(url, label) => setPreview({ url, label })} />
            <ImageThumb url={p.selfie} label="手持证件照" onPreview={(url, label) => setPreview({ url, label })} />
          </div>
        )}
        {user.kycRemark && user.kycStatus === 2 && (
          <p className="mt-3 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700">拒绝原因：{user.kycRemark}</p>
        )}
      </SectionCard>

      <SectionCard
        title="地址验证（POA）"
        extra={
          <div className="flex items-center gap-2">
            <StatusBadge tone={address.tone}>{address.text}</StatusBadge>
            {user.profile.addressStatus === 0 && (
              <>
                <Button variant="primary" className="h-7 px-2 text-xs" onClick={() => { setReviewAction('approve'); setReviewRemark(''); setReviewOpen('address'); }}>
                  通过
                </Button>
                <Button variant="danger" className="h-7 px-2 text-xs" onClick={() => { setReviewAction('reject'); setReviewRemark(''); setReviewOpen('address'); }}>
                  拒绝
                </Button>
              </>
            )}
          </div>
        }
      >
        {p.addressSkipped ? (
          <p className="mb-3 text-xs text-slate-500">用户在开户流程中跳过了地址验证，未上传证明文件。</p>
        ) : p.addressStatus === 0 ? (
          <p className="mb-3 text-xs text-slate-500">用户已提交地址证明文件，等待审核。可前往审核管理 - 地址认证审核处理。</p>
        ) : p.addressStatus === 1 ? (
          <p className="mb-3 text-xs text-slate-500">地址验证已通过。</p>
        ) : p.addressStatus === 2 ? (
          <p className="mb-3 text-xs text-slate-500">地址验证已被拒绝，用户可重新上传证明文件。</p>
        ) : (
          <p className="mb-3 text-xs text-slate-500">用户尚未提交地址验证材料。</p>
        )}
        <div className="flex flex-wrap items-start gap-3">
          {/* 跳过地址验证 → 不展示证明文件图片；已添加部分资料 → 展示已上传的文件 */}
          {!p.addressSkipped && (
            <ImageThumb url={p.addressProof} label="地址证明文件" onPreview={(url, label) => setPreview({ url, label })} />
          )}
          <div className="min-w-48 flex-1 space-y-2">
            <InfoField label="详细地址" value={p.detailAddress || '未提交'} />
            <InfoField label="城市 / 邮编" value={p.city ? `${p.city} ${p.zipCode}` : '未提交'} />
            <InfoField
              label="证明文件"
              value={
                p.addressProof ? (
                  <button
                    type="button"
                    className="font-medium text-blue-600 hover:text-blue-700"
                    onClick={() => setPreview({ url: resolveFileUrl(p.addressProof), label: '地址证明文件' })}
                  >
                    点击查看证明文件
                  </button>
                ) : p.addressSkipped ? (
                  '已跳过'
                ) : (
                  '未上传'
                )
              }
            />
          </div>
        </div>
      </SectionCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="国家与合规承诺">
          <InfoField label="居住国家/地区" value={p.country} />
          <InfoField label="国籍" value={p.nationality} />
          <InfoField label="非美国税务居民" value={<BoolBadge value={p.acceptNotUs} trueText="已确认" falseText="未确认" />} />
          <InfoField label="隐私政策" value={<BoolBadge value={p.acceptPrivacy} trueText="已同意" falseText="未同意" />} />
          <InfoField label="非政治敏感人物" value={<BoolBadge value={p.acceptNotPep} trueText="已确认" falseText="未确认" />} />
          <InfoField label="注册填写邀请码" value={p.inviteCode || '-'} />
        </SectionCard>

        <SectionCard title="个人信息">
          <InfoField label="完整姓名" value={p.fullName || '未填写'} />
          <InfoField label="出生日期" value={p.birthDate || '未填写'} />
          <InfoField label="语言偏好" value={p.language === 'vi' ? 'Tiếng Việt' : p.language === 'ar' ? 'العربية' : p.language === 'tr' ? 'Türkçe' : p.language === 'ru' ? 'Русский' : p.language === 'hi' ? 'हिन्दी' : p.language === 'ko' ? '한국어' : p.language === 'ja' ? '日本語' : p.language === 'bn' ? 'বাংলা' : p.language === 'ur' ? 'اردو' : p.language} />
          <InfoField label="开户当前步骤" value={openStepText[p.currentStep]} />
          <InfoField label="开户完成时间" value={p.completedTime || '未完成'} />
          <InfoField label="草稿更新时间" value={p.draftUpdateTime} />
        </SectionCard>

        <SectionCard title="就业信息">
          <InfoField label="就业状态" value={p.employmentStatus || '未填写'} />
          <InfoField label="所属行业" value={p.industry || '未填写'} />
          <InfoField label="职位级别" value={p.jobTitle || '未填写'} />
          <InfoField label="资金来源" value={p.sourceOfFunds || '未填写'} />
          <InfoField label="公司名称" value={p.companyName || '未填写'} />
        </SectionCard>

        <SectionCard title="身份与地址验证">
          <InfoField label="证件类型" value={p.idType || '未提交'} />
          <InfoField label="证件号码" value={p.idNumber || '未提交'} />
          <InfoField label="身份验证" value={<BoolBadge value={!p.identitySkipped && !!p.idNumber} trueText="已提交" falseText={p.identitySkipped ? '已跳过' : '未提交'} />} />
          <InfoField label="详细地址" value={p.detailAddress || '未提交'} />
          <InfoField label="城市 / 邮编" value={p.city ? `${p.city} ${p.zipCode}` : '未提交'} />
          <InfoField label="地址验证" value={<BoolBadge value={!p.addressSkipped && !!p.detailAddress} trueText="已提交" falseText={p.addressSkipped ? '已跳过' : '未提交'} />} />
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="适用性评估作答">
          {p.investAnswers.length === 0 ? (
            <p className="text-sm text-slate-500">未作答</p>
          ) : (
            <>
              {p.investAnswers.map((item) => (
                <InfoField key={item.question} label={item.question} value={item.answer} />
              ))}
              {/* 适用性评估仅存档展示，无人工复核环节 */}
            </>
          )}
        </SectionCard>

        <SectionCard title="知识评估作答">
          {p.knowledgeAnswers.length === 0 ? (
            <p className="text-sm text-slate-500">未作答</p>
          ) : (
            <>
              {/* 前端 APP 开户流程中知识评估必须全部答对方可进入下一步，因此不存在错误作答 */}
              {p.knowledgeAnswers.map((item) => (
                <InfoField key={item.question} label={item.question} value="正确" tone="success" />
              ))}
              <div className="mt-2">
                <StatusBadge tone="green">全部正确</StatusBadge>
              </div>
            </>
          )}
        </SectionCard>
      </div>

      {preview && (
        <Modal title={preview.label} onClose={() => setPreview(null)} widthClass="max-w-2xl">
          <img src={preview.url} alt={preview.label} className="w-full rounded-md" />
        </Modal>
      )}

      {reviewOpen && reviewMeta && (
        <Modal title={reviewMeta.title} onClose={() => setReviewOpen(null)} widthClass="max-w-md">
          <div className="space-y-3 text-sm text-slate-600">
            <div className="flex items-center gap-2">
              <Button
                variant={reviewAction === 'approve' ? 'primary' : undefined}
                onClick={() => setReviewAction('approve')}
              >
                通过
              </Button>
              <Button
                variant={reviewAction === 'reject' ? 'danger' : undefined}
                onClick={() => setReviewAction('reject')}
              >
                拒绝
              </Button>
            </div>
            {reviewAction === 'reject' && (
              <div>
                <label className="mb-1 block text-xs text-slate-500">拒绝原因（必填，将展示给用户）</label>
                <textarea
                  className={`${textareaClass} w-full`}
                  rows={4}
                  value={reviewRemark}
                  onChange={(event) => setReviewRemark(event.target.value)}
                  placeholder={reviewOpen === 'identity' ? '例如：证件照片模糊，无法辨认信息' : '例如：证明文件非近3个月内，且未显示姓名地址'}
                />
              </div>
            )}
            {reviewAction === 'approve' && (
              <p className="text-xs text-slate-500">确认无误后点击下方「确认」提交审核结果。</p>
            )}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button onClick={() => setReviewOpen(null)}>取消</Button>
            <Button variant="primary" disabled={reviewLoading} onClick={() => void submitReview()}>
              确认
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
