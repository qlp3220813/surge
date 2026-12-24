/**
 * 阿里云社区(aliyun_web.js) Cheerio 加载失败 - 一键修复脚本
 *
 * 在 Surge 脚本编辑器里直接粘贴全文运行（或挂成 generic 脚本运行一次后删除即可）。
 * 原理：aliyun_web.js 写死了已失效的 mirror.ghproxy.com 下载地址，但它每次运行会优先读取
 *      $persistentStore 里键名为 Cheerio_code 的缓存源码。这里提前把正确的库源码写进这个键。
 */

const TARGET_KEY = 'Cheerio_code'; // leiyiyan 脚本读取的固定键名
const LOCAL_CACHE_KEY = 'cache.cheerio.qlp3220813.js'; // 之前自检脚本缓存过的源码（如有可直接复用）
const GOOD_URLS = [
  'https://cdn.jsdelivr.net/gh/Yuheng0101/X@main/Utils/cheerio.js',
  'https://raw.githubusercontent.com/Yuheng0101/X/main/Utils/cheerio.js'
];

function finish(title, body) {
  console.log(title + '\n' + body);
  $notification.post(title, '', body, { 'auto-dismiss': false });
  $done();
}

function verifySource(code) {
  if (typeof code !== 'string' || code.length < 100000 || code.indexOf('createCheerio') === -1) {
    throw new Error('内容不是有效的 cheerio 源码（长度=' + (code ? code.length : 0) + '）');
  }
  // 独立初始化验证 cheerio 可用（不污染当前脚本全局作用域）
  const cheerio = new Function(code + '\n;return createCheerio();')();
  const $ = cheerio.load('<span class="t">阿里云测试</span>');
  if ($('.t').text() !== '阿里云测试') {
    throw new Error('cheerio 解析自测失败');
  }
  return true;
}

// 1. 先看看之前自检脚本缓存过的源码能不能直接拿来用（免下载）
let existing = null;
try {
  const localCache = $persistentStore.read(LOCAL_CACHE_KEY);
  if (localCache && verifySource(localCache)) existing = localCache;
} catch (e) {
  console.log('本地缓存不可用，改为联网下载: ' + e);
}

if (existing) {
  saveAndReport(existing, '本地已缓存的源码（免下载）');
} else {
  downloadNext(0);
}

function downloadNext(i) {
  if (i >= GOOD_URLS.length) {
    return finish('❌ cheerio 源码下载失败', '两个下载地址都没成功，请确认 Surge 已开启代理，然后再运行一次本脚本');
  }
  const url = GOOD_URLS[i];
  console.log('尝试下载: ' + url);
  $httpClient.get({ url: url, timeout: 20 }, (err, resp, body) => {
    if (err || !body || body.length < 100000) {
      console.log('该地址失败，换下一个: ' + (err || (resp && resp.status)));
      return downloadNext(i + 1);
    }
    try {
      saveAndReport(body, '网络下载（已同步缓存）');
      $persistentStore.write(body, LOCAL_CACHE_KEY);
    } catch (e) {
      downloadNext(i + 1);
    }
  });
}

function saveAndReport(code, sourceLabel) {
  // 2. 验证源码可用
  verifySource(code);

  // 3. 写入目标脚本读取的键
  const ok = $persistentStore.write(code, TARGET_KEY);
  const readBack = $persistentStore.read(TARGET_KEY);
  if (!ok || readBack !== code) {
    return finish('❌ 缓存写入失败', '$persistentStore 写入后校验不一致，请重试');
  }

  // 4. 顺手检查阿里云 Cookie 是否已配置，提前提醒下一步
  const cookie = $persistentStore.read('aliyunWeb_data');
  const cookieTip = (cookie && cookie.length > 10)
    ? '✅ 检测到阿里云 Cookie（aliyunWeb_data）已配置，可以直接去运行「阿里云社区」脚本了。'
    : '⚠️ 还没检测到阿里云 Cookie（aliyunWeb_data）。Cheerio 问题已修好，但跑任务前还需要先抓一次 Cookie：\n' +
      '在 Surge 配置 [Script] 加 http-response 脚本（pattern=developer\\.aliyun\\.com/developer/api/my/user/getUser, requires-body=true）并给 developer.aliyun.com 开 MITM，然后用 Safari 登录 developer.aliyun.com 触发抓取。';

  finish('✅ Cheerio 缓存修复成功',
    '来源: ' + sourceLabel + '\n写入键: ' + TARGET_KEY + '（' + Math.round(code.length / 1024) + 'KB，已校验可读可执行）\n\n' + cookieTip);
}
