/**
 * fix-Cheerio.js
 * 阿里云社区(aliyun_web.js) Cheerio 缓存自动修复 / 自检脚本
 *
 * 原理：
 *   leiyiyan 的 aliyun_web.js 写死了已失效的 mirror.ghproxy.com 下载地址，但运行前会优先读取
 *   $persistentStore 里的 Cheerio_code。本脚本保证这个键里始终是有效的 cheerio 源码。
 *
 * 两种运行方式：
 *   1. 自动触发（type=event, event-name=engine-started）：
 *      - 缓存已正常 -> 静默秒退，不联网、不弹通知（适合每次 Surge 启动自动跑）
 *      - 缓存缺失/损坏 -> 自动下载修复并弹一次成功通知（换机云同步后也能自动补齐）
 *   2. 手动运行（长按脚本运行、或粘到脚本编辑器运行）：
 *      - 无论是否修复都弹出详细结果，方便确认状态。
 */

const TARGET_KEY = 'Cheerio_code'; // aliyun_web.js 读取的固定键名
const LOCAL_CACHE_KEY = 'cache.cheerio.qlp3220813.js'; // 其他自检脚本可能缓存过的源码
const GOOD_URLS = [
  'https://cdn.jsdelivr.net/gh/Yuheng0101/X@main/Utils/cheerio.js',
  'https://raw.githubusercontent.com/Yuheng0101/X/main/Utils/cheerio.js',
  'https://raw.githubusercontent.com/qlp3220813/surge/main/cheerio.js'
];

const eventName = (typeof $event !== 'undefined' && $event && $event.name) || '';
const trigger = typeof $trigger !== 'undefined' ? $trigger : '';
const isManual = eventName === 'manually' || trigger === 'editor' || trigger === 'intent' || trigger === 'button';

function notify(title, body) {
  console.log(title + '\n' + body);
  $notification.post(title, '', body);
  $done();
}

function silentDone(msg) {
  console.log(msg);
  $done();
}

// 校验一段文本是否确实是可用的 cheerio 源码（防止把 404 页面或错误文本写进缓存）
function isValidSource(code) {
  try {
    if (typeof code !== 'string' || code.length < 100000 || code.indexOf('createCheerio') === -1) {
      return false;
    }
    const cheerio = new Function(code + '\n;return createCheerio();')();
    const $ = cheerio.load('<span class="t">阿里云测试</span>');
    return $('.t').text() === '阿里云测试';
  } catch (e) {
    return false;
  }
}

// 主流程：先看目标键本身是否健康
const current = $persistentStore.read(TARGET_KEY);
if (current && isValidSource(current)) {
  const cookie = $persistentStore.read('aliyunWeb_data');
  if (isManual) {
    notify('✅ Cheerio 缓存正常（无需修复）',
      TARGET_KEY + ' 已存在且校验通过（' + Math.round(current.length / 1024) + 'KB）\n阿里云 Cookie: ' + (cookie ? '已配置' : '未配置（运行任务前需先抓取）'));
  } else {
    silentDone('Cheerio_code 缓存正常，跳过');
  }
} else {
  // 缓存缺失或已损坏（例如之前写入了 "error code: 530"），开始修复
  console.log('Cheerio_code 缺失或损坏，开始修复...');
  let localCache = $persistentStore.read(LOCAL_CACHE_KEY);
  if (localCache && isValidSource(localCache)) {
    writeAndFinish(localCache, '复用本地已缓存的 cheerio 源码');
  } else {
    downloadNext(0);
  }
}

function downloadNext(i) {
  if (i >= GOOD_URLS.length) {
    return notify('❌ Cheerio 自动修复失败', '所有下载地址均失败，请确认 Surge 代理已开启，稍后手动长按本脚本重试');
  }
  const url = GOOD_URLS[i];
  console.log('尝试下载: ' + url);
  $httpClient.get({ url: url, timeout: 20 }, (err, resp, body) => {
    if (err || !isValidSource(body)) {
      console.log('下载无效，尝试下一地址: ' + (err || (resp && resp.status)));
      return downloadNext(i + 1);
    }
    writeAndFinish(body, '已从网络下载: ' + url);
  });
}

function writeAndFinish(code, sourceDesc) {
  const ok = $persistentStore.write(code, TARGET_KEY);
  const verify = $persistentStore.read(TARGET_KEY);
  const cookie = $persistentStore.read('aliyunWeb_data');
  const cookieTip = cookie
    ? '✅ 阿里云 Cookie (aliyunWeb_data) 已配置。'
    : '⚠️ 阿里云 Cookie (aliyunWeb_data) 尚未配置，执行任务前请先通过 http-response 脚本抓 Cookie。';

  if (ok && verify === code) {
    $persistentStore.write(code, LOCAL_CACHE_KEY);
    notify('✅ Cheerio 缓存修复成功',
      sourceDesc + '\n已写入 ' + TARGET_KEY + ' 并校验通过\n\n' + cookieTip +
      (isManual ? '\n现在可以运行「阿里云社区」脚本了。' : ''));
  } else {
    notify('❌ Cheerio 缓存写入失败', '$persistentStore 写入后校验不一致，请重试');
  }
}
