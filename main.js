const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const url = require('url'); 
const fs = require('fs');  
const { processVideoTask } = require('./videoProcessor');
const { runPreProcessor } = require('./preProcessor');

// ✨✨✨ 在这里引入你刚刚装好的硬件扫描库
const { machineIdSync } = require('node-machine-id');

app.disableHardwareAcceleration(); 
app.commandLine.appendSwitch('no-sandbox'); 
app.commandLine.appendSwitch('disable-gpu'); 
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('disable-gpu-rasterization');
app.commandLine.appendSwitch('disable-accelerated-2d-canvas');

let mainWindow;
let splashWindow;

function createWindow() {
  splashWindow = new BrowserWindow({
    width: 600, 
    height: 400,
    frame: false,       
    transparent: true,   
    alwaysOnTop: true,   
    show: false,         
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false 
    }
  });

  const splashUrl = url.pathToFileURL(path.join(__dirname, 'splash.png')).href;
  const splashHTML = `
    <style>
      body { margin: 0; display: flex; align-items: center; justify-content: center; background: transparent; height: 100vh; overflow: hidden; }
      img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 12px; }
    </style>
    <img src="${splashUrl}">
  `;

  splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(splashHTML)}`);
  splashWindow.once('ready-to-show', () => { splashWindow.show(); });

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    show: false,         
    backgroundColor: '#18181b', 
    icon: path.join(__dirname, 'logo.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });
  
  mainWindow.setMenu(null);
  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.once('ready-to-show', () => {
    setTimeout(() => {
      mainWindow.show(); 
      if (splashWindow) {
        splashWindow.destroy(); 
        splashWindow = null;
      }
    }, 3000); 
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ==========================================
// 📡 IPC 通讯接口集
// ==========================================

// ✨✨✨ 终极修补：接待前端请求硬件码的接待员！
ipcMain.handle('get-machine-id', () => {
    try {
        return machineIdSync({ original: true });
    } catch (error) {
        console.error("获取机器码失败:", error);
        return "UNKNOWN-MACHINE-ID"; 
    }
});

// 1. 路径选择逻辑
ipcMain.handle('select-path', async (event, { type, isFolder }) => {
    const properties = isFolder ? ['openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'];
    const filters = [];
    if (!isFolder) {
        if (type === 'videoDir' || type === 'introVideoDir' || type === 'washInputDir') {
            filters.push({ name: 'Videos', extensions: ['mp4', 'mov', 'avi', 'mkv'] });
        }
        if (type === 'bgmPath' || type === 'voicePath') filters.push({ name: 'Audio', extensions: ['mp3', 'wav'] });
        if (type === 'srtPath') filters.push({ name: 'Subtitles', extensions: ['srt', 'ass'] });
        if (type === 'fontPath') filters.push({ name: 'Fonts', extensions: ['ttf', 'ttc', 'otf'] }); 
    }
    const result = await dialog.showOpenDialog({ properties, filters });
    if (!result.canceled) return result.filePaths;
    return null;
});

// 支持多个文件/文件夹混合统计
ipcMain.handle('count-media-files', async (event, { paths, type }) => {
    if (!paths) return 0;
    const pathArray = Array.isArray(paths) ? paths : [paths];
    let exts = [];
    if (type === 'image') exts = ['.png', '.jpg', '.jpeg', '.bmp', '.webp'];
    else if (type === 'audio') exts = ['.mp3', '.wav', '.aac', '.m4a'];
    else exts = ['.mp4', '.mov', '.avi', '.mkv', '.wmv'];

    let totalCount = 0;
    function countFilesRecursive(targetPath) {
        try {
            const stat = fs.statSync(targetPath);
            if (stat.isDirectory()) {
                const items = fs.readdirSync(targetPath);
                for (const item of items) {
                    countFilesRecursive(path.join(targetPath, item));
                }
            } else {
                const ext = path.extname(targetPath).toLowerCase();
                if (exts.includes(ext) && !path.basename(targetPath).startsWith('.')) {
                    totalCount++;
                }
            }
        } catch (err) {}
    }
    for (const p of pathArray) {
        countFilesRecursive(p);
    }
    return totalCount;
});

// 2. 核心渲染调度逻辑
ipcMain.handle('start-processing', async (event, args) => {
  const { videoDir, voicePath, bgmPath, outputPath, options } = args;
  try {
    const originalLog = console.log;
    console.log = (...logArgs) => {
      originalLog(...logArgs);
      event.sender.send('process-log', logArgs.join(' '));
    };

    const count = parseInt(options.outputCount) || 1;
    const maxConcurrent = parseInt(options.concurrentCount) || 1; 

    console.log(`\n🔥 当前输出分辨率: ${options.resolution}P | 并发火力: ${maxConcurrent} | 总量: ${count}`);

    for (let i = 0; i < count; i += maxConcurrent) {
        const promises = [];
        for (let j = 0; j < maxConcurrent && (i + j) < count; j++) {
            const currentIndex = i + j + 1;
            console.log(`▶ 正在分配第 ${currentIndex}/${count} 个任务进入渲染列车...`);
            promises.push(
                processVideoTask(videoDir, voicePath, bgmPath, outputPath, options, currentIndex)
                .catch(err => console.log(`❌ 第 ${currentIndex} 个任务失败: ${err.message}`))
            );
        }
        await Promise.all(promises);
    }
    
    console.log = originalLog;
    return { success: true, message: '视频批量裂变已全部完成！' };
  } catch (error) {
    return { success: false, message: error.message };
  }
});

// 3. 独立的素材清洗工厂通道
ipcMain.handle('start-washing', async (event, args) => {
    const { inputDir, outputDir, options } = args;
    try {
        const originalLog = console.log;
        console.log = (...logArgs) => {
            originalLog(...logArgs);
            event.sender.send('process-log', logArgs.join(' '));
        };

        const result = await runPreProcessor(inputDir, outputDir, options);
        
        console.log = originalLog;
        return result;
    } catch (error) {
        return { success: false, message: error.message };
    }
});