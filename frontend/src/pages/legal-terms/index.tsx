import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { tx } from '../../i18n/text';
import termsMarkdown from './terms.md?raw';

type Block =
  | { type: 'h1' | 'h2' | 'p'; text: string }
  | { type: 'ul' | 'ol'; items: string[] };

/** 解析官网同源的 Markdown 文档（仅支持文档用到的标题/段落/列表语法） */
function parseMarkdown(markdown: string): Block[] {
  const blocks: Block[] = [];
  let list: Extract<Block, { items: string[] }> | null = null;

  for (const raw of markdown.split('\n')) {
    const line = raw.trim();
    if (!line) {
      list = null;
      continue;
    }
    if (line.startsWith('## ')) {
      blocks.push({ type: 'h2', text: line.slice(3) });
      list = null;
      continue;
    }
    if (line.startsWith('# ')) {
      blocks.push({ type: 'h1', text: line.slice(2) });
      list = null;
      continue;
    }
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      if (list?.type !== 'ul') {
        list = { type: 'ul', items: [] };
        blocks.push(list);
      }
      list.items.push(bullet[1]);
      continue;
    }
    const ordered = /^\d+\.\s+(.*)$/.exec(line);
    if (ordered) {
      if (list?.type !== 'ol') {
        list = { type: 'ol', items: [] };
        blocks.push(list);
      }
      list.items.push(ordered[1]);
      continue;
    }
    blocks.push({ type: 'p', text: line });
    list = null;
  }

  return blocks;
}

/** 行内加粗 **xxx** */
function InlineText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith('**') && part.endsWith('**') ? (
          <strong key={index} className="font-semibold text-white">{part.slice(2, -2)}</strong>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </>
  );
}

/** 条款与政策详情页：内容与官网 /terms 保持一致（同一份文档） */
export default function LegalTerms() {
  const navigate = useNavigate();
  const blocks = useMemo(() => parseMarkdown(termsMarkdown), []);

  return (
    <div className="min-h-screen bg-[#09090b] pb-16 text-white">
      <div className="sticky top-0 z-20 flex h-[60px] items-center border-b border-white/5 bg-[#09090b]/90 px-4 backdrop-blur-md">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label={tx('返回')}
          className="-ms-2 flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-white/10"
        >
          <ChevronLeft size={24} className="rtl:rotate-180 text-white" />
        </button>
        <h1 className="absolute start-1/2 -translate-x-1/2 rtl:translate-x-1/2 text-[16px] font-bold text-white">
          {tx('隐私政策')}
        </h1>
        <div className="w-10" />
      </div>

      <article className="mx-auto w-full max-w-md px-5 py-5">
        {blocks.map((block, index) => {
          if (block.type === 'ul' || block.type === 'ol') {
            const ListTag = block.type;
            return (
              <ListTag
                key={index}
                className={`mb-3 list-inside space-y-1.5 ps-1 text-[13px] leading-6 text-white/70 ${
                  block.type === 'ul' ? 'list-disc' : 'list-decimal'
                }`}
              >
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex}>
                    <InlineText text={item} />
                  </li>
                ))}
              </ListTag>
            );
          }
          if (block.type === 'h2') {
            return (
              <h2 key={index} className="mb-2 mt-6 text-[15px] font-bold leading-6 text-white">
                <InlineText text={block.text} />
              </h2>
            );
          }
          if (block.type === 'h1') {
            return (
              <h2 key={index} className="mb-3 text-[20px] font-bold leading-7 text-white">
                <InlineText text={block.text} />
              </h2>
            );
          }
          if (block.type === 'p') {
            return (
              <p key={index} className="mb-3 text-[13px] leading-6 text-white/70">
                <InlineText text={block.text} />
              </p>
            );
          }
          return null;
        })}
      </article>
    </div>
  );
}
