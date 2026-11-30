import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';

@Catch(HttpException)
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const ctx = host.switchToHttp(); // 获取请求上下文
    const response = ctx.getResponse(); // 获取请求上下文中的 response对象
    const status = exception.getStatus(); // 获取异常状态码
    const exceptionResponse: any = exception.getResponse();
    let validMessage = '';

    if (typeof exceptionResponse === 'object') {
      validMessage =
        typeof exceptionResponse.message === 'string'
          ? exceptionResponse.message
          : exceptionResponse.message[0];
    }
    const message = exception.message
      ? exception.message
      : `${status >= 500 ? 'Service Error' : 'Client Error'}`;
    const normalizedMessage = validMessage || message;
    const errorResponse: Record<string, any> = {
      data: {},
      msg: normalizedMessage,
      message: normalizedMessage,
      code: -1,
    };
    // 业务附加字段透传（如登录拦截的禁用原因 reasonKey/reason，供 APP 端多语言展示）
    if (exceptionResponse && typeof exceptionResponse === 'object') {
      if (typeof exceptionResponse.reasonKey === 'string' && exceptionResponse.reasonKey) {
        errorResponse.reasonKey = exceptionResponse.reasonKey;
      }
      if (typeof exceptionResponse.reason === 'string' && exceptionResponse.reason) {
        errorResponse.reason = exceptionResponse.reason;
      }
      // 错误码化报错（方案 §5.3）：透传 code/params，前端按 error.<errorCode> 渲染用户语言
      if (typeof exceptionResponse.code === 'string' && exceptionResponse.code) {
        errorResponse.errorCode = exceptionResponse.code;
        if (exceptionResponse.params && typeof exceptionResponse.params === 'object') {
          errorResponse.params = exceptionResponse.params;
        }
      }
    }

    // 设置返回的状态码， 请求头，发送错误信息
    response.status(status);
    response.header('Content-Type', 'application/json; charset=utf-8');
    response.send(errorResponse);
  }
}
