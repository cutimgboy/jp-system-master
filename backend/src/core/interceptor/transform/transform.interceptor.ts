import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { map, Observable } from 'rxjs';

interface ApiEnvelope<T = unknown> {
  code: number;
  data: T;
  msg: string;
  /** 业务错误码（错误码化报错，前端按 error.<errorCode> 做多语言映射） */
  errorCode?: string;
  /** 错误码文案插值参数 */
  params?: Record<string, unknown>;
  /** 账户限制原因标识（reasonKey 落库，APP 报错按用户语言翻译） */
  reasonKey?: string;
  /** 账户限制原因文案（reasonKey 翻译未命中时兜底展示） */
  reason?: string;
}

@Injectable()
export class TransformInterceptor implements NestInterceptor {
  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
  }

  private isLegacyEnvelope(
    value: unknown,
  ): value is {
    code?: number;
    data: unknown;
    msg?: string;
    message?: string;
    errorCode?: string;
    params?: Record<string, unknown>;
    reasonKey?: string;
    reason?: string;
  } {
    return this.isRecord(value) && 'data' in value && ('code' in value || 'msg' in value || 'message' in value);
  }

  private isSuccessEnvelope(
    value: unknown,
  ): value is { success: boolean; data: unknown; message?: string } {
    return this.isRecord(value) && 'success' in value && 'data' in value;
  }

  private normalizeResponse<T>(data: T): ApiEnvelope {
    if (this.isLegacyEnvelope(data)) {
      const envelope: ApiEnvelope = {
        data: data.data,
        code: typeof data.code === 'number' ? data.code : 0,
        msg:
          typeof data.msg === 'string'
            ? data.msg
            : typeof data.message === 'string'
              ? data.message
              : '请求成功',
      };
      // 错误码化报错透传：前端据 errorCode 渲染用户语言文案（方案 §5.3）
      if (typeof data.errorCode === 'string' && data.errorCode) {
        envelope.errorCode = data.errorCode;
        if (data.params) envelope.params = data.params;
      }
      // 账户限制原因透传：APP 报错按 reasonKey 翻译用户语言，未命中回退 reason 兜底文案
      if (typeof data.reasonKey === 'string' && data.reasonKey) {
        envelope.reasonKey = data.reasonKey;
      }
      if (typeof data.reason === 'string' && data.reason) {
        envelope.reason = data.reason;
      }
      return envelope;
    }

    if (this.isSuccessEnvelope(data)) {
      return {
        data: data.data,
        code: data.success ? 0 : -1,
        msg:
          typeof data.message === 'string'
            ? data.message
            : data.success
              ? '请求成功'
              : '请求失败',
      };
    }

    return {
      data,
      code: 0,
      msg: '请求成功',
    };
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(
      map((data) => this.normalizeResponse(data)),
    );
  }
}
