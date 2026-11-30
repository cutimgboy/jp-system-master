#!/usr/bin/env python3
"""
并发重复结算验收脚本（P0 修复验收）
场景：10 个并发人工结算请求打到同一订单，断言资金只变动一次。
判定不看 HTTP 返回形态（幂等实现可能让重复请求也返回 200+最新订单），
只看数据库终态：
  1) demo 余额净变动 == 单次结算盈亏
  2) frozen_balance 归位（只解冻一次）
  3) fund_flows 中该订单的 trade_win 流水恰好 1 条
  4) 订单行 status=closed、profit_loss 符合单次结算
  5) 服务全程无连接失败/崩溃
"""
import concurrent.futures
import json
import subprocess
import sys
import urllib.error
import urllib.request

BASE = 'http://localhost:3000'
MYSQL = '/Users/liujiajun/.local/share/jp-dev-db/mysql/bin/mysql'
UID = 80000013
PHONE = '13633333333'


def sql(q):
    r = subprocess.run([MYSQL, '-uroot', 'jp_system', '-N', '-B', '-e', q],
                       capture_output=True, text=True)
    if r.returncode != 0:
        print('SQL FAIL:', r.stderr.strip())
        sys.exit(2)
    return r.stdout.strip()


def req(method, path, body=None, token=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE + path, data=data, method=method,
                               headers={'Content-Type': 'application/json'})
    if token:
        r.add_header('Authorization', 'Bearer ' + token)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, json.loads(resp.read())
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read())
        except Exception:
            return e.code, {}
    except Exception as e:
        return -1, {'err': str(e)}


def balances():
    row = sql(f"SELECT balance, frozen_balance FROM user_accounts WHERE user_id={UID} AND account_type='demo'")
    b, f = row.split('\t')
    return float(b), float(f)


def main():
    # 1. 登录
    st, r = req('POST', '/auth/admin-login', {'username': 'admin', 'password': 'admin123'})
    admin_token = r['data']['access_token']
    st, r = req('POST', '/auth/sms-login', {'phone': PHONE, 'code': '123456'})
    user_token = r['data']['token']
    print(f"[1] 登录 OK admin={bool(admin_token)} user={bool(user_token)}")

    # 2. 清理该用户遗留的 demo BTC 在途订单（ensureNoOpenOrder 会阻止重复开仓）
    st, r = req('GET', '/trade/orders/open', token=user_token)
    for o in (r.get('data') or []):
        if o.get('stockCode') == 'BTC' and o.get('accountType') == 'demo':
            req('POST', f"/admin/orders/{o['id']}/manual-settle",
                {'closePrice': o.get('openPrice')}, token=admin_token)
            print(f"[2] 预清理遗留订单 #{o['id']}")

    # 3. 开仓（demo, bull, profitRate=100 → 盈利=本金）
    order = None
    for amount in (10, 50, 100):
        st, r = req('POST', '/trade/order', {
            'stockCode': 'BTC', 'tradeType': 'bull', 'investmentAmount': amount,
            'durationSeconds': 300, 'profitRate': 100, 'accountType': 'demo',
        }, token=user_token)
        if st in (200, 201) and r.get('data', {}).get('id'):
            order = r['data']
            print(f"[3] 开仓成功 #{order['id']} 金额={amount} openPrice={order['openPrice']}")
            break
        print(f"    金额 {amount} 被拒: st={st} resp={json.dumps(r, ensure_ascii=False)[:200]}")
    if not order:
        print('FAIL: 无法创建测试订单')
        sys.exit(1)

    oid = order['id']
    order_no = order.get('orderNo')
    amount = float(order['investmentAmount'])
    close_price = round(float(order['openPrice']) * 1.05, 6)  # bull 涨 5% → WIN

    b0, f0 = balances()
    print(f"[4] 结算前 demo balance={b0} frozen={f0}")

    # 5. 10 并发人工结算
    def settle(_):
        return req('POST', f'/admin/orders/{oid}/manual-settle',
                   {'closePrice': close_price, 'remark': '并发验收'}, token=admin_token)

    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        results = list(ex.map(settle, range(10)))
    codes = [c for c, _ in results]
    conn_fail = sum(1 for c in codes if c == -1)
    ok = sum(1 for c, body in results if c == 200 and body.get('code') == 0)
    print(f"[5] 并发完成: ok={ok} http_codes={sorted(set(codes))} 连接失败={conn_fail}")

    # 6. 终态断言
    b1, f1 = balances()
    flow_cnt = int(sql(f"SELECT COUNT(*) FROM fund_flows WHERE related_no='{order_no}' AND flow_type='trade_win'"))
    order_row = sql(f"SELECT status, result, profit_loss FROM trade_orders WHERE id={oid}")
    status, result, profit = order_row.split('\t')
    profit = float(profit)

    print(f"[6] 结算后 demo balance={b1} frozen={f1}")
    print(f"    订单: status={status} result={result} profit_loss={profit}")
    print(f"    trade_win 流水条数={flow_cnt}")

    checks = {
        '无连接失败/崩溃': conn_fail == 0,
        f'余额净变动==单次盈亏({profit})': abs((b1 - b0) - profit) < 0.005,
        f'冻结只解冻一次(变动=-{amount})': abs((f1 - f0) + amount) < 0.005,
        '盈利流水恰好1条': flow_cnt == 1,
        '订单已平仓且结果=win': status == 'closed' and result == 'win',
    }
    all_pass = all(checks.values())
    for k, v in checks.items():
        print(f"    {'PASS' if v else 'FAIL'} - {k}")
    print('\n=== 验收结果:', 'PASS' if all_pass else 'FAIL', '===')
    sys.exit(0 if all_pass else 1)


if __name__ == '__main__':
    main()
