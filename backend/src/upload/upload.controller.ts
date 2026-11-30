import { BadRequestException, Controller, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { randomUUID } from 'crypto';
import { extname, join } from 'path';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { JwtAuthGuard } from '../user/guards/jwt-auth.guard';

const UPLOAD_DIR = join(process.cwd(), 'uploads');
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'];
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

/**
 * SVG 净化：SVG 是可执行 XML，可内嵌 <script>、on* 事件、javascript: 链接，
 * 存到同源 /uploads/ 下被浏览器直接打开时会在后端同源上下文执行脚本（存储型 XSS）。
 * 上传落盘前移除全部脚本载体，仅保留纯矢量图形能力。
 */
const sanitizeSvg = (svg: string): string =>
  svg
    .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script[^>]*\/?>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, '')
    .replace(/<(iframe|embed|object)[^>]*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(xlink:href|href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '')
    .replace(/\s(xlink:href|href|src)\s*=\s*javascript:[^\s>]+/gi, '');

@Controller('upload')
@UseGuards(JwtAuthGuard)
export class UploadController {
  /** 图片上传：multipart/form-data 字段名 file，返回 { url: '/uploads/xxx.jpg' }；SVG 落盘前净化 */
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          mkdirSync(UPLOAD_DIR, { recursive: true });
          cb(null, UPLOAD_DIR);
        },
        filename: (_req, file, cb) => {
          const ext = extname(file.originalname).toLowerCase() || '.jpg';
          cb(null, `${Date.now()}-${randomUUID().slice(0, 8)}${ext}`);
        },
      }),
      limits: { fileSize: MAX_FILE_SIZE },
      fileFilter: (_req, file, cb) => {
        if (!ALLOWED_MIME.includes(file.mimetype)) {
          cb(new BadRequestException({ code: 'UPLOAD_TYPE_INVALID', message: '仅支持 JPG/PNG/WebP/SVG 图片' }), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  upload(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException({ code: 'UPLOAD_FILE_REQUIRED', message: '请选择要上传的图片' });
    }
    if (file.mimetype === 'image/svg+xml') {
      const svg = readFileSync(file.path, 'utf8');
      if (!/<svg[\s>]/i.test(svg)) {
        throw new BadRequestException({ code: 'UPLOAD_SVG_INVALID', message: 'SVG 内容不合法' });
      }
      writeFileSync(file.path, sanitizeSvg(svg), 'utf8');
    }
    return {
      data: { url: `/uploads/${file.filename}` },
      code: 0,
      msg: '上传成功',
    };
  }
}
