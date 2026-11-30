# JP System 生产部署

在安装了 Docker Engine 和 Docker Compose v2.24.4 或更新版本的服务器上克隆本仓库。所有命令从仓库根目录执行。

## 配置服务器

```sh
umask 077
cp .env.production.example .env
chmod 600 .env
```

在服务器上编辑 `.env`。填写 `MYSQL_ROOT_PASSWORD` 和 `DB_PASSWD`，设置至少 32 个字符的 `JWT_SECRET` 和至少 12 个字符的 `ADMIN_PASSWORD`。全新安装的后台用户名是 `admin`。

把 `PUBLIC_ORIGIN` 设置为对外的用户端地址，例如 `https://trading.example.com`，省略结尾斜杠。把浏览器实际访问的用户端和后台地址加入 `CORS_ORIGINS`，以逗号分隔。使用 HTTPS 时由服务器外层反向代理处理证书和 TLS。

默认使用模拟行情。接通真实行情时设置 `MOCK_QUOTE_DATA=false` 和私有的 `QUOTE_WS_TOKEN`。如需沿用固定短信验证码，在服务器的 `.env` 设置 `ENABLE_FIXED_SMS_CODE=true` 和 `FIXED_SMS_CODE`。

需要切换镜像源时，在 `.env` 设置 `MYSQL_IMAGE`、`REDIS_IMAGE`、`NODE_IMAGE` 和 `NGINX_IMAGE`，并保留对应的镜像版本。

## 启动

```sh
docker compose -f docker-compose.yml -f compose.production.yaml config --quiet
COMPOSE_PARALLEL_LIMIT=1 docker compose -f docker-compose.yml -f compose.production.yaml up -d --build --wait
docker compose -f docker-compose.yml -f compose.production.yaml ps
```

首次启动会初始化空数据库、品种配置和管理员。带有完整迁移记录的数据库跳过初始化导入。

用户端在 `PUBLIC_ORIGIN`，官网在同一地址的 `/website/`，管理后台默认使用服务器的 `8080` 端口。后端端口绑定到服务器回环地址，浏览器通过两个站点的 `/api` 访问。修改 `PUBLIC_ORIGIN` 后重新构建官网，使页面链接和二维码使用新地址。

## 启用构建缓存清理

在启用了 systemd、使用默认 Docker 构建器且支持相应 `docker buildx prune` 参数的服务器上，从仓库根目录安装定时任务。

```sh
sudo install -m 0644 scripts/ops/jp-build-cache.service scripts/ops/jp-build-cache.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now jp-build-cache.timer
```

## 迁移现有数据

将私有的 `.env`、MySQL 完整备份和 `uploads-data` 中的上传文件通过受控渠道迁移。恢复 MySQL 前只启动数据库，等备份还原完成后再执行完整启动命令。恢复后使用数据库中已有的管理员密码。

```sh
docker compose -f docker-compose.yml -f compose.production.yaml up -d --wait mysql
docker compose -f docker-compose.yml -f compose.production.yaml exec -T mysql \
  sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot "$MYSQL_DATABASE"' < /private/jp-system.sql
docker compose -f docker-compose.yml -f compose.production.yaml build backend
docker compose -f docker-compose.yml -f compose.production.yaml run --rm -T --no-deps \
  --entrypoint tar backend -xzf - -C /app/uploads < /private/uploads.tar.gz
```

上传文件归档的根目录应是 `uploads-data` 卷里的内容。完成还原后，执行上面的完整启动命令。
