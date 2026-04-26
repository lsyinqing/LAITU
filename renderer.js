// ==========================================
// 🔄 开机自动检查更新
// ==========================================
async function checkUpdate() {
    try {
        const currentVersion = "3.1.7"; // 你本地代码当前的版本
        const response = await fetch('https://lingshu-jihuoma.zeabur.app/api/check-update');
        const data = await response.json();

        // 如果服务器上的版本和本地不一样，就弹窗提示！
        if (data.latestVersion !== currentVersion) {
            alert(`🚀 发现新版本 v${data.latestVersion}！\n\n${data.updateMessage}\n\n请复制以下链接到浏览器下载最新版：\n${data.downloadUrl}`);
            
            // 如果是强制更新，就卡死在这里不让往下走
            if (data.forceUpdate) {
                document.body.innerHTML = `<h2 style="color:red; text-align:center; margin-top:20vh;">软件已过期，请务必下载最新版使用！<br><br><a href="${data.downloadUrl}" target="_blank" style="color:#10b981;">点击这里去下载</a></h2>`;
                return;
            }
        }
    } catch (error) {
        console.log("检查更新失败，跳过..."); // 断网或者服务器挂了，就不管它，继续让客户用
    }
}

// 软件一打开，立刻执行检查
checkUpdate();
// ==========================================
// 🔐 登录与机器码验证逻辑 (照妖镜排错版)
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    const loginBtn = document.getElementById('loginBtn');
    const loginMsg = document.getElementById('loginMsg');

    if (loginBtn) {
        loginBtn.addEventListener('click', async () => {
            const key = document.getElementById('licenseInput').value.trim();
            if (!key) {
                loginMsg.innerText = "❌ 请输入卡密！";
                return;
            }

            loginBtn.innerText = "⏳ 正在连接云端...";
            loginBtn.disabled = true;
            loginMsg.innerText = "";

            try {
                // 1. 测试是否是获取机器码报错
                let hwid = "unknown";
                try {
                    // 注意前面加了 await ！！！
hwid = await window.electronAPI.getMachineId();
                } catch (hwidErr) {
                    throw new Error("硬件扫描失败: " + hwidErr.message);
                }

                // 2. 发起网络请求
                const response = await fetch('https://lingshu-jihuoma.zeabur.app/api/verify', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        licenseKey: key,
                        machineId: hwid
                    })
                });

                // 3. 测试是否是服务器返回了 500 或 404 错误
                if (!response.ok) {
                    throw new Error(`服务器响应异常: HTTP ${response.status}`);
                }

                const result = await response.json();

                if (result.success) {
                    document.getElementById('loginOverlay').style.display = 'none';
                    document.getElementById('mainApp').style.display = 'flex';
                } else {
                    loginMsg.innerText = result.message;
                    loginBtn.innerText = "验证失败";
                }
            } catch (error) {
                // ⚠️ 照妖镜核心：把底层最真实的死因直接暴露在红字里！
                loginMsg.innerText = "❌ 错误详情: " + error.message;
            } finally {
                loginBtn.disabled = false;
                if (document.getElementById('loginOverlay').style.display !== 'none') {
                    loginBtn.innerText = "立即激活并登录";
                }
            }
        });
    }
});
// ==========================================
// 🚀 核心 UI 变量绑定
// ==========================================
const startBtn = document.getElementById('startBtn');
const logDiv = document.getElementById('logConsole');

const exportModal = document.getElementById('exportModal');
const exportCircle = document.getElementById('exportCircle');
const exportPercent = document.getElementById('exportPercent');
const exportLogList = document.getElementById('exportLogList');
const exportTimerText = document.getElementById('exportTimerText');
let renderTimerInterval;
let renderStartTime;

const startWashBtn = document.getElementById('startWashBtn');
let washTotalCount = 1; 

// ==========================================
// 🖱️ 顶部标签切换逻辑
// ==========================================
const tabFission = document.getElementById('tabFission');
const tabWash = document.getElementById('tabWash');
const pageFission = document.getElementById('pageFission');
const pageWash = document.getElementById('pageWash');

if(tabFission && tabWash && pageFission && pageWash) {
    tabFission.addEventListener('click', () => {
        tabFission.classList.add('active');
        tabWash.classList.remove('active');
        pageFission.classList.add('active');
        pageWash.classList.remove('active');
    });

    tabWash.addEventListener('click', () => {
        tabWash.classList.add('active');
        tabFission.classList.remove('active');
        pageWash.classList.add('active');
        pageFission.classList.remove('active');
    });
}

// ==========================================
// 🎨 皮肤与布局切换
// ==========================================
const themeSel = document.getElementById('themeSelector');
if (themeSel) {
    themeSel.addEventListener('change', (e) => {
        document.documentElement.setAttribute('data-theme', e.target.value);
    });
}

const layoutSel = document.getElementById('layoutSelector');
if (layoutSel) {
    layoutSel.addEventListener('change', (e) => {
        document.documentElement.setAttribute('data-layout', e.target.value);
    });
}

// ==========================================
// ⚙️ 安全参数提取器
// ==========================================
window.updateSlider = function(id, value, unit) {
    const el = document.getElementById(id + 'Val');
    if(el) el.innerText = value + unit;
    localStorage.setItem(id, value);
    calculateIntensity();
}

function loadSettings() {
    const sliders = [
        { id: 'voiceVolume', unit: 'x' }, { id: 'bgmVolume', unit: '' }, { id: 'masterVolume', unit: 'x' },
        { id: 'bgmSpeedMin', unit: 'x' }, { id: 'bgmSpeedMax', unit: 'x' }, { id: 'bgmPitchMin', unit: '' },
        { id: 'bgmPitchMax', unit: '' }, { id: 'videoSpeedMin', unit: 'x' }, { id: 'videoSpeedMax', unit: 'x' },
        { id: 'maxRotation', unit: '°' }, { id: 'introCount', unit: '' },
        { id: 'stickerAlpha', unit: '' } 
    ];
    sliders.forEach(slider => {
        const savedValue = localStorage.getItem(slider.id);
        if (savedValue !== null) {
            const el = document.getElementById(slider.id);
            if (el) el.value = savedValue;
            const valEl = document.getElementById(slider.id + 'Val');
            if (valEl) valEl.innerText = savedValue + slider.unit;
        }
    });
}

function getNum(id, defaultVal) {
    const el = document.getElementById(id);
    if (!el || !el.value) return defaultVal;
    return parseFloat(el.value);
}

function getPath(id) {
    const el = document.getElementById(id);
    if (!el || !el.dataset || !el.dataset.paths || el.dataset.paths === '""') return null;
    try { return JSON.parse(el.dataset.paths); } catch(e) { return null; }
}

function calculateIntensity() {
    let score = 20; 
    const vMin = getNum('videoSpeedMin', 1);
    const vMax = getNum('videoSpeedMax', 1);
    score += Math.abs(vMax - vMin) * 30; 
    
    const rot = getNum('maxRotation', 0);
    score += rot * 2; 
    
    const bSpeedMin = getNum('bgmSpeedMin', 1);
    const bSpeedMax = getNum('bgmSpeedMax', 1);
    score += Math.abs(bSpeedMax - bSpeedMin) * 30;
    
    const bPitchMin = getNum('bgmPitchMin', 1);
    const bPitchMax = getNum('bgmPitchMax', 1);
    score += Math.abs(bPitchMax - bPitchMin) * 100;
    
    const videoData = getPath('videoDir');
    if (videoData && videoData.length > 1) score += 10;
    
    score = Math.min(100, Math.max(0, score));
    
    const bar = document.getElementById('intensityBar');
    const textEl = document.getElementById('intensityText');
    if(bar && textEl) {
        bar.style.width = score + '%';
        textEl.innerText = Math.round(score) + '%';
        bar.style.backgroundColor = score < 50 ? 'var(--danger-color)' : (score < 80 ? 'var(--warning-color)' : 'var(--success-color)');
    }
}

// ==========================================
// 📂 ✨ 核心：全自动数量统计系统 & BGM无限叠加 (终极精准版)
// ==========================================
window.selectPath = async function(type, isFolder) {
    try {
        const result = await window.electronAPI.selectPath({ type, isFolder });
        if (result && result.length > 0) {
            const inputEl = document.getElementById(type);
            if(inputEl) {
                // ✨ BGM 无限叠加逻辑：如果是 BGM，就把新路径和老路径合并
                let finalPaths = result;
                if (type === 'bgmPath') {
                    let oldPaths = [];
                    try {
                        if (inputEl.dataset.paths) oldPaths = JSON.parse(inputEl.dataset.paths);
                    } catch(e) {}
                    // 合并新旧路径，并去重（防止用户重复选同一个文件夹）
                    finalPaths = [...new Set([...oldPaths, ...result])];
                }

                inputEl.value = finalPaths.join('; '); 
                inputEl.dataset.paths = JSON.stringify(finalPaths); 
                
                // --- ✨ 核心：全自动数量统计逻辑 ---
                let finalCount = 0;
                let unit = "个视频";
                let scanType = 'video';

                // 1. 动态确定要扫描的文件类型和显示的单位
                if (type === 'stickerDir') { 
                    scanType = 'image'; 
                    unit = "张贴纸"; 
                } else if (type === 'watermarkDir') { // ✨ 修复：告诉后台这是图片库
                    scanType = 'image'; 
                    unit = "张角标图"; 
                } else if (type === 'bgmPath' || type === 'voicePath') { 
                    scanType = 'audio'; 
                    unit = "首音频"; 
                }

                // 2. ✨ 终极调用：把所有路径（不管是文件还是文件夹）一股脑扔给后台去精准数数！
                // 调用我们在 main.js 里刚升级的“无限套娃扫描器”
                finalCount = await window.electronAPI.countMediaFiles({ paths: finalPaths, type: scanType });

                // 更新 UI 提示文字
                const countId = type + 'Count'; 
                let countEl = document.getElementById(countId);
                
                if(!countEl) {
                    // 容错处理：如果 HTML 没配置对应的 Count ID 标签，就显示在 input 的悬浮提示里
                    inputEl.title = `已选中 ${finalCount} ${unit}`;
                } else {
                    countEl.innerText = `✅ 已加载 ${finalCount} ${unit}`;
                }
            }
        }
        if (typeof calculateIntensity === 'function') calculateIntensity();
    } catch (err) {
        console.error("选取路径失败:", err);
    }
};

// ✨ 新增：一键清空 BGM 库功能
window.clearBgm = function() {
    const inputEl = document.getElementById('bgmPath');
    const countEl = document.getElementById('bgmPathCount');
    if (inputEl) {
        inputEl.value = '';
        inputEl.dataset.paths = '';
    }
    if (countEl) {
        countEl.innerText = '(未选素材)';
    }
    calculateIntensity();
};

// ==========================================
// 📡 后台日志监听器 (裂变和洗稿通用)
// ==========================================
window.electronAPI.onProcessLog((msg) => {
    if (msg.includes('[WashStart]||')) {
        washTotalCount = msg.split('||')[1];
        return;
    }

    if (msg.includes('[Progress]||') || msg.includes('[WashProgress]||')) {
        const parts = msg.split('||');
        const type = parts[0]; 
        const taskIndex = parts[1];
        const percent = parts[2];
        
        if (type === '[Progress]') {
            const countEl = document.getElementById('outputCount');
            const mainTitle = document.getElementById('exportMainTitle');
            if(mainTitle) mainTitle.innerText = `正在裂变 ${taskIndex} / ${countEl ? countEl.value : 1}`;
        } else {
            const mainTitle = document.getElementById('exportMainTitle');
            if(mainTitle) mainTitle.innerText = `正在提纯 ${taskIndex} / ${washTotalCount}`;
        }

        if(exportPercent) exportPercent.innerText = `${percent}%`;
        if(exportCircle) exportCircle.style.background = `conic-gradient(#10b981 ${percent}%, #2a3036 ${percent}%)`;
        return; 
    }

    if(!exportLogList) return;

    const logItem = document.createElement('div');
    if (msg.includes('✅') || msg.includes('提纯完毕')) logItem.style.color = '#10b981';
    else if (msg.includes('❌') || msg.includes('失败')) logItem.style.color = '#ef4444';
    
    const lastLog = exportLogList.querySelector('.current-log');
    if (lastLog) lastLog.classList.remove('current-log');
    
    logItem.className = 'current-log';
    logItem.innerText = `> ${msg}`;
    exportLogList.appendChild(logItem);
    exportLogList.scrollTop = exportLogList.scrollHeight;
    
    if (logDiv) {
        logDiv.innerHTML += `> ${msg}<br>`;
        logDiv.scrollTop = logDiv.scrollHeight;
    }
});

window.electronAPI.onProcessProgress(() => {});

// ==========================================
// 🎬 引擎一：启动矩阵裂变
// ==========================================
if(startBtn) {
    startBtn.addEventListener('click', async () => {
        const videoDir = getPath('videoDir');
        const voicePath = getPath('voicePath');
        const bgmPath = getPath('bgmPath');
        let outputDir = getPath('outputDir');
        if (outputDir && Array.isArray(outputDir)) outputDir = outputDir[0];
        else {
            const outEl = document.getElementById('outputDir');
            outputDir = outEl ? outEl.value : null;
        }

        if (!videoDir || !voicePath || !bgmPath || !outputDir) {
            alert('请先在媒体池中选择必需的文件路径！'); return;
        }

        const options = {
            introVideoDir: getPath('introVideoDir'),
            stickerDir: getPath('stickerDir'),
            watermarkDir: getPath('watermarkDir'), // ✨ 新增：把全屏水印文件夹路径传给底层
            introCount: getNum('introCount', 1),
            introTrimStart: getNum('introTrimStart', 0), // ✨ 新增：开头掐头秒数
            introTrimEnd: getNum('introTrimEnd', 0),     // ✨ 新增：开头去尾秒数
            stickerAlpha: getNum('stickerAlpha', 0.05), 
            fitStrategy: document.getElementById('fitStrategy').value, 
            
            bgmSpeedMin: getNum('bgmSpeedMin', 1),
            bgmSpeedMax: getNum('bgmSpeedMax', 1),
            bgmPitchMin: getNum('bgmPitchMin', 1),
            bgmPitchMax: getNum('bgmPitchMax', 1),
            
            videoSpeedMin: getNum('videoSpeedMin', 1),
            videoSpeedMax: getNum('videoSpeedMax', 1),
            maxRotation: getNum('maxRotation', 0),
            
            voiceVolume: getNum('voiceVolume', 1),
            bgmVolume: getNum('bgmVolume', -80),
            masterVolume: getNum('masterVolume', 1),
            
            engine: document.getElementById('engineSelect') ? document.getElementById('engineSelect').value : 'gpu',
            resolution: document.getElementById('resolutionSelect') ? document.getElementById('resolutionSelect').value : '720',
            concurrentCount: getNum('concurrentCount', 3),
            outputCount: getNum('outputCount', 1),
            
            outputPrefix: document.getElementById('outputPrefix') ? document.getElementById('outputPrefix').value : '视频裂变',
            createSubFolder: document.getElementById('createSubFolder') ? document.getElementById('createSubFolder').checked : true,
            
            badgeText: document.getElementById('badgeText') ? document.getElementById('badgeText').value : '',
            sideText: document.getElementById('sideText') ? document.getElementById('sideText').value : 'AI生成，仅供娱乐',
            sideTextLayout: document.getElementById('sideTextLayout') ? document.getElementById('sideTextLayout').value : 'vertical',
            bottomText: document.getElementById('bottomText') ? document.getElementById('bottomText').value : '故事纯属虚构，请勿模仿；内容均属于广告创意，无任何不良导向',
            
            srtPath: getPath('srtPath') ? getPath('srtPath')[0] : (document.getElementById('srtPath') ? document.getElementById('srtPath').value : null),
            passedFontPath: getPath('fontPath') ? getPath('fontPath')[0] : null,
            subFontName: document.getElementById('subFontName') ? document.getElementById('subFontName').value : 'Microsoft YaHei',
            subSize: getNum('subSize', 22),
            subMargin: getNum('subMargin', 150),
            subColor: document.getElementById('subColor') ? document.getElementById('subColor').value : '#FFFFFF',
            subOutlineColor: document.getElementById('subOutlineColor') ? document.getElementById('subOutlineColor').value : '#000000',
            subOutlineWidth: getNum('subOutlineWidth', 1.5)
        };

        if(exportModal) exportModal.classList.add('show'); 
        if(exportLogList) exportLogList.innerHTML = ''; 
        const pathText = document.getElementById('exportPathText');
        if(pathText) pathText.innerText = `输出到: ${outputDir}`;
        
        renderStartTime = Date.now();
        if(exportTimerText) exportTimerText.innerText = '耗时: 00:00';
        renderTimerInterval = setInterval(() => {
            const diff = Math.floor((Date.now() - renderStartTime) / 1000);
            if(exportTimerText) exportTimerText.innerText = `耗时: ${String(Math.floor(diff/60)).padStart(2,'0')}:${String(diff%60).padStart(2,'0')}`;
        }, 1000);

        startBtn.disabled = true;

        try {
            const result = await window.electronAPI.startProcessing({
                videoDir, voicePath, bgmPath, outputPath: outputDir, options
            });
            if (result && result.success) {
                alert('🎉 视频矩阵裂变全部完成！');
                new Notification('灵枢Pro', { body: '所有视频任务已导出成功，请查看输出目录。' });
            }
            if(logDiv) logDiv.innerHTML += `<br><span style="color: ${result.success ? 'var(--success-color)' : 'var(--danger-color)'};">> ${result.message}</span><br>`;
        } catch (error) {
            if(logDiv) logDiv.innerHTML += `<br><span style="color: var(--danger-color);">> [系统致命错误] ${error.message}</span><br>`;
        } finally {
            startBtn.disabled = false; 
            clearInterval(renderTimerInterval);
            setTimeout(() => { if(exportModal) exportModal.classList.remove('show'); }, 2000); 
        }
    });
}

// ==========================================
// 🧽 引擎二：启动工业洗稿
// ==========================================
if(startWashBtn) {
    startWashBtn.addEventListener('click', async () => {
        const inputDirArr = getPath('washInputDir');
        const outputDirArr = getPath('washOutputDir');

        if (!inputDirArr || !outputDirArr) {
            alert('请先选择脏素材目录和洗白后的输出目录！');
            return;
        }

        const inputDir = inputDirArr[0];
        const outputDir = outputDirArr[0];
        
        const options = {
            resolution: document.getElementById('washResolution') ? document.getElementById('washResolution').value : '720',
            orientation: document.getElementById('washOrientation') ? document.getElementById('washOrientation').value : 'vertical',
            concurrentCount: getNum('concurrentCount', 3),
            washTrimStart: getNum('washTrimStart', 0), // ✨ 新增：洗稿掐头
            washTrimEnd: getNum('washTrimEnd', 0)      // ✨ 新增：洗稿去尾
        };

        if(exportModal) exportModal.classList.add('show'); 
        if(exportLogList) exportLogList.innerHTML = ''; 
        const ePath = document.getElementById('exportPathText');
        if(ePath) ePath.innerText = `提纯入: ${outputDir}`;

        renderStartTime = Date.now();
        if(exportTimerText) exportTimerText.innerText = '耗时: 00:00';
        renderTimerInterval = setInterval(() => {
            const diff = Math.floor((Date.now() - renderStartTime) / 1000);
            if(exportTimerText) exportTimerText.innerText = `耗时: ${String(Math.floor(diff/60)).padStart(2,'0')}:${String(diff%60).padStart(2,'0')}`;
        }, 1000);

        startWashBtn.disabled = true;

        try {
            const result = await window.electronAPI.startWashing({ inputDir, outputDir, options });
            if(logDiv) logDiv.innerHTML += `<br><span style="color: ${result.success ? 'var(--success-color)' : 'var(--danger-color)'};">> ${result.message}</span><br>`;
        } catch (error) {
            if(logDiv) logDiv.innerHTML += `<br><span style="color: var(--danger-color);">> [清洗引擎崩溃] ${error.message}</span><br>`;
        } finally {
            startWashBtn.disabled = false;
            clearInterval(renderTimerInterval);
            setTimeout(() => { if(exportModal) exportModal.classList.remove('show'); }, 2000); 
        }
    });
}

// 初始化启动
loadSettings();
calculateIntensity();

// ==========================================
// 💾 ✨ 预设/模板 保存与读取系统
// ==========================================
// 定义所有需要被保存的输入框、滑块、下拉菜单的 ID
const presetFields = [
    // 路径类
    'introVideoDir', 'videoDir', 'stickerDir', 'voicePath', 'srtPath', 'bgmPath', 'outputDir', 'fontPath', 'watermarkDir', // ✨ 新增：让预设系统记住全屏水印
    // 文本类
    'outputPrefix', 'badgeText', 'sideText', 'bottomText',
    // 下拉框类
    'concurrentCount', 'engineSelect', 'resolutionSelect', 'fitStrategy', 'sideTextLayout', 'subFontName',
    // 颜色与复选框
    'subColor', 'subOutlineColor', 'createSubFolder',
    // 滑块与数字类
    'introCount', 'introTrimStart', 'introTrimEnd', 'outputCount', 'subSize', 'subMargin', 'subOutlineWidth',
    'voiceVolume', 'bgmVolume', 'masterVolume', 'bgmSpeedMin', 'bgmSpeedMax', 
    'bgmPitchMin', 'bgmPitchMax', 'videoSpeedMin', 'videoSpeedMax', 'maxRotation', 'stickerAlpha', // 👈 注意这里必须有一个逗号！
    
    // 洗稿工厂专属
    'washResolution', 'washOrientation', 'washTrimStart', 'washTrimEnd'
];

// 点击保存按钮
document.getElementById('btnSavePreset').addEventListener('click', () => {
    const presetName = document.getElementById('presetSelector').value;
    const presetData = {};

    presetFields.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        
        if (el.type === 'checkbox') {
            presetData[id] = el.checked;
        } else {
            presetData[id] = el.value;
            // 如果是路径输入框，还要把隐藏的真实路径(dataset.paths)存起来
            if (el.dataset && el.dataset.paths) {
                presetData[id + '_paths'] = el.dataset.paths;
            }
        }
    });

    // 存入浏览器本地存储
    localStorage.setItem(presetName, JSON.stringify(presetData));
    
    const presetText = document.getElementById('presetSelector').options[document.getElementById('presetSelector').selectedIndex].text;
    alert(`✅ 成功保存到【${presetText}】！\n\n你当前界面的所有参数、路径、文字都已保存。下次打开软件可直接读取。`);
});

// 点击读取按钮
document.getElementById('btnLoadPreset').addEventListener('click', () => {
    const presetName = document.getElementById('presetSelector').value;
    const savedData = localStorage.getItem(presetName);

    if (!savedData) {
        alert('⚠️ 该预设为空！请先配置好参数后点击“保存”。');
        return;
    }

    const presetData = JSON.parse(savedData);

    presetFields.forEach(id => {
        const el = document.getElementById(id);
        if (!el || presetData[id] === undefined) return;

        if (el.type === 'checkbox') {
            el.checked = presetData[id];
        } else {
            el.value = presetData[id];
            // 恢复隐藏的真实路径
            if (presetData[id + '_paths']) {
                el.dataset.paths = presetData[id + '_paths'];
            }
            
            // 如果是滑块，需要触发 UI 数字更新
            if (el.type === 'range') {
                let unit = '';
                if(['voiceVolume', 'masterVolume', 'bgmSpeedMin', 'bgmSpeedMax', 'videoSpeedMin', 'videoSpeedMax'].includes(id)) unit = 'x';
                if(id === 'maxRotation') unit = '°';
                updateSlider(id, el.value, unit);
            }
        }
    });
    
    // 重新计算去重强度条
    calculateIntensity();
    
    const presetText = document.getElementById('presetSelector').options[document.getElementById('presetSelector').selectedIndex].text;
    alert(`📂 成功读取【${presetText}】！`);
});