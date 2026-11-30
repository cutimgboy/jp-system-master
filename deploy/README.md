# JP System 生产部署

**在本地构建并打包镜像。服务器只接收发布包、校验和导入镜像，再启动容器。** 服务器需要 Docker Engine 和 Docker Compose v2.24.4 或更新版本。

发布前确认服务器架构、端口和磁盘余量。磁盘需要同时容纳上传的压缩包和导入后的镜像。升级已有部署时，先记录 Compose 项目名、当前镜像和数据卷，并备份 MySQL、上传文件和部署配置。

## 1. 本地构建和上传

在本地检出要发布的 Git 提交，从仓库根目录用 Bash 执行。替换下方的服务器地址和公网地址，并按目标架构选择 `linux/amd64`（x86_64）或 `linux/arm64`（aarch64）。使用 HTTPS 时，由服务器外层反向代理处理证书和 TLS。

以下命令包含新安装所需的 MySQL 和 Redis 镜像。迁移已有数据库时，先确认这两个镜像与源服务器版本兼容。镜像源可通过下方变量调整。

```bash
(
  set -euo pipefail
  target='deploy@server.example.com'
  public_origin='https://trading.example.com'
  platform='linux/amd64'
  node_image='node:22-alpine'
  nginx_image='nginx:1.27-alpine'
  mysql_image='mysql:8.4'
  redis_image='redis:7-alpine'

  test -z "$(git status --porcelain)" || {
    printf '%s\n' '请从干净的 Git 检出构建发布包。' >&2
    exit 1
  }

  release="$(git rev-parse --short=12 HEAD)-$(date -u +%Y%m%dT%H%M%SZ)"
  bundle="$(mktemp -d)/jp-system-$release"
  mkdir "$bundle"

  for app in backend frontend admin website; do
    args=(--build-arg "NODE_IMAGE=$node_image")
    case "$app" in
      frontend|admin) args+=(--build-arg "NGINX_IMAGE=$nginx_image" --build-arg VITE_API_URL=/api) ;;
      website) args+=(--build-arg "PUBLIC_ORIGIN=$public_origin") ;;
    esac
    docker buildx build --platform "$platform" --load "${args[@]}" \
      -t "jp-system-$app:$release" "./$app"
  done
  docker pull --platform "$platform" "$mysql_image"
  docker pull --platform "$platform" "$redis_image"

  git archive HEAD docker-compose.yml compose.production.yaml .env.production.example \
    deploy/nginx/website.conf scripts/ops/bootstrap-production.cjs | tar -xf - -C "$bundle"

  {
    printf 'services:\n'
    for service in seed backend frontend admin website; do
      app="$service"
      if [ "$service" = seed ]; then app=backend; fi
      printf '  %s:\n    image: jp-system-%s:%s\n    build: !reset null\n    pull_policy: never\n' \
        "$service" "$app" "$release"
    done
    printf '  mysql:\n    image: "%s"\n    pull_policy: never\n' "$mysql_image"
    printf '  redis:\n    image: "%s"\n    pull_policy: never\n' "$redis_image"
  } > "$bundle/compose.runtime.yaml"

  docker image save "jp-system-backend:$release" "jp-system-frontend:$release" \
    "jp-system-admin:$release" "jp-system-website:$release" \
    "$mysql_image" "$redis_image" | gzip -1 > "$bundle/images.tar.gz"

  cd "$bundle"
  if command -v sha256sum >/dev/null; then
    sha256sum images.tar.gz > images.tar.gz.sha256
  else
    shasum -a 256 images.tar.gz > images.tar.gz.sha256
  fi

  ssh "$target" 'mkdir -p "$HOME/jp-releases"'
  scp -r "$bundle" "${target}:jp-releases/"
  printf '发布编号：%s\n' "$release"
)
```

发布包包含镜像、Compose 配置和初始化所需文件。生产 `.env`、数据库备份和上传文件通过私有渠道单独交接。

## 2. 服务器导入镜像和配置

登录服务器，把下方的发布编号换成本地输出中的值。

```bash
release='替换为发布编号'
cd "$HOME/jp-releases/jp-system-$release"
sha256sum -c images.tar.gz.sha256 && docker image load -i images.tar.gz
```

镜像校验和导入成功后，全新安装可从模板创建 `.env`。迁移时，将原来的私有 `.env` 安全复制到发布目录，再按新域名调整地址。

```bash
umask 077
if [ ! -e .env ]; then cp .env.production.example .env; fi
chmod 600 .env
```

在服务器上填写 `MYSQL_ROOT_PASSWORD` 和 `DB_PASSWD`。新安装需要至少 32 个字符的 `JWT_SECRET` 和至少 12 个字符的 `ADMIN_PASSWORD`，后台用户名是 `admin`。迁移时保留原数据库凭据和 JWT 密钥，使用数据库里的现有管理员密码。

`PUBLIC_ORIGIN` 必须与构建官网时的 `public_origin` 一致，省略结尾斜杠。`CORS_ORIGINS` 填写浏览器实际访问的用户端和后台地址，以逗号分隔。变更公网地址后，在本地重新构建官网。默认使用模拟行情，接通真实行情需要 `MOCK_QUOTE_DATA=false` 和私有的 `QUOTE_WS_TOKEN`。固定短信验证码通过 `ENABLE_FIXED_SMS_CODE` 和 `FIXED_SMS_CODE` 配置。

## 3. 启动和验收

在发布目录的同一个 Bash 会话里执行以下命令，并使用固定的 Compose 项目名。原机升级时将示例中的 `project` 改为正在运行的项目名，并复用原部署的端口、网络、自定义挂载和数据卷。将原部署的专用覆盖文件及其引用的挂载文件复制到新发布目录，并在 `compose` 数组里把该覆盖文件放到 `compose.production.yaml` 与 `compose.runtime.yaml` 之间。最后一层使用本次导入的镜像。

```bash
project='jp-system'
compose=(docker compose -p "$project" -f docker-compose.yml -f compose.production.yaml -f compose.runtime.yaml)
"${compose[@]}" config --quiet
"${compose[@]}" config --images
```

核对输出的镜像均已导入。全新部署执行以下命令。如果需要恢复备份，先执行下文的迁移步骤。

```bash
"${compose[@]}" up -d --no-build --pull never --wait
"${compose[@]}" ps
```

原机升级时，确认 MySQL 和 Redis 健康且数据库结构与新版本兼容，再在维护窗口更新应用容器。

```bash
"${compose[@]}" up -d --no-deps --no-build --pull never --wait backend
"${compose[@]}" up -d --no-deps --no-build --pull never --wait website frontend admin
"${compose[@]}" ps
```

用户端在 `PUBLIC_ORIGIN`，官网在同一地址的 `/website/`，管理后台默认使用服务器的 `8080` 端口。后端端口绑定到服务器回环地址，浏览器通过站点的 `/api` 访问。用测试账号验证用户端和后台登录，并核对官网静态资源、实时行情和容器日志。

保留上一个版本的镜像和 Compose 配置。应用验收失败时，用原项目名、原配置和 `--no-build --pull never` 重新启动旧应用镜像，继续使用原数据卷。若升级涉及数据库迁移，切换前先确认对应的回滚步骤。

## 恢复数据库和上传文件

迁移到新服务器时，先用导入的镜像启动 MySQL，再恢复完整备份。上传文件归档的根目录应是 `uploads-data` 卷内的内容。以下命令复用上文定义的 `compose` 数组，并使用本次导入的后端镜像解包上传文件。

```bash
"${compose[@]}" up -d --no-build --pull never --wait mysql
"${compose[@]}" exec -T mysql \
  sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot "$MYSQL_DATABASE"' < /private/jp-system.sql
"${compose[@]}" run --rm -T --no-deps --pull never \
  --entrypoint tar backend -xzf - -C /app/uploads < /private/uploads.tar.gz
```

确认数据已还原后，再执行全量启动。带有完整迁移记录的数据库会跳过初始化导入，空数据库会初始化品种配置和管理员。
