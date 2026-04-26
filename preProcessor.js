const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const fs = require('fs');

// ✨ 引入 ffprobe 探测器，用于获取视频时长
let ffmpegPath = require('@ffmpeg-installer/ffmpeg').path;
let ffprobePath = require('@ffprobe-installer/ffprobe').path;

if (ffmpegPath.includes('app.asar')) ffmpegPath = ffmpegPath.replace('app.asar', 'app.asar.unpacked');
if (ffprobePath.includes('app.asar')) ffprobePath = ffprobePath.replace('app.asar', 'app.asar.unpacked');

ffmpeg.setFfmpegPath(ffmpegPath);
ffmpeg.setFfprobePath(ffprobePath);

// 获取视频时长的工具函数
function getVideoDuration(filePath) {
    return new Promise((resolve) => {
        ffmpeg.ffprobe(filePath, (err, metadata) => {
            if (err || !metadata || !metadata.format || !metadata.format.duration) {
                resolve(0);
            } else {
                resolve(parseFloat(metadata.format.duration));
            }
        });
    });
}

// 无限套娃文件夹递归扫描器
function getAllVideoFiles(dirPath, arrayOfFiles = []) {
    const files = fs.readdirSync(dirPath);

    files.forEach(function(file) {
        const fullPath = path.join(dirPath, file);
        if (fs.statSync(fullPath).isDirectory()) {
            arrayOfFiles = getAllVideoFiles(fullPath, arrayOfFiles);
        } else {
            const ext = path.extname(file).toLowerCase();
            if (['.mp4', '.mov', '.avi', '.mkv'].includes(ext) && !file.startsWith('.')) {
                arrayOfFiles.push(fullPath);
            }
        }
    });
    return arrayOfFiles;
}

// 单个视频的清洗流水线 (✨ 改为 async 函数，为了等待时长探测)
async function washSingleVideo(inputPath, outputPath, options, taskIndex) {
    const { resolution = '720', orientation = 'vertical', washTrimStart = 0, washTrimEnd = 0 } = options;

    // ✨ 1. 探测视频真实时长
    const duration = await getVideoDuration(inputPath);
    let trimStart = 0;
    let targetDuration = 0;

    // ✨ 2. 智能防崩溃安全锁
    if (duration > washTrimStart + washTrimEnd + 0.5) {
        trimStart = washTrimStart;
        targetDuration = duration - washTrimStart - washTrimEnd;
    } else if (washTrimStart > 0 || washTrimEnd > 0) {
        console.log(`[Wash ⚠️] 视频过短(${duration}s)，跳过裁剪保护引擎: ${path.basename(inputPath)}`);
    }

    return new Promise((resolve) => {
        // 3. 动态计算目标分辨率
        let targetW = 720;
        let targetH = 1280;
        if (resolution === '1080') {
            targetW = 1080;
            targetH = 1920;
        }
        if (orientation === 'horizontal') {
            [targetW, targetH] = [targetH, targetW];
        }

        // 4. 核心神级滤镜
        const vfString = `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},setsar=1:1,fps=30,format=yuv420p`;

        let cmd = ffmpeg(inputPath);

        // ✨ 5. 注入裁剪指令 (极速裁剪模式)
        if (trimStart > 0) {
            cmd = cmd.setStartTime(trimStart); // 掐头
        }
        if (targetDuration > 0) {
            cmd = cmd.setDuration(targetDuration); // 限制总时长 (相当于去尾)
        }

        cmd.outputOptions([
                '-c:v h264_nvenc', 
                '-preset default', 
                '-b:v 4000k',      
                '-maxrate 5000k',  
                '-bufsize 8000k',
                '-pix_fmt yuv420p',
                '-an',             
                '-sn'              
            ])
            .videoFilters(vfString)
            .on('progress', (progress) => {
                if (progress.percent) {
                    const pct = Math.min(99, Math.round(progress.percent));
                    console.log(`[WashProgress]||${taskIndex}||${pct}`);
                }
            })
            .on('end', () => {
                console.log(`[WashProgress]||${taskIndex}||100`);
                console.log(`[Wash ✅] 提纯完毕: ${path.basename(outputPath)}`);
                resolve(true);
            })
            .on('error', (err) => {
                console.log(`[Wash ❌] 清洗失败跳过 - ${path.basename(inputPath)}: ${err.message}`);
                resolve(false); 
            })
            .save(outputPath);
    });
}

// 批量调度中心
async function runPreProcessor(inputDir, outputDir, options) {
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }

    const allVideoPaths = getAllVideoFiles(inputDir);

    if (allVideoPaths.length === 0) throw new Error('输入目录及其子目录中没有找到可用的视频文件！');

    const total = allVideoPaths.length;
    console.log(`\n🌊 素材清洗工厂启动！共发现 ${total} 个脏素材（包含子文件夹），准备用 NVENC 强行洗白...`);
    
    console.log(`[WashStart]||${total}`);

    const maxConcurrent = parseInt(options.concurrentCount) || 3; 

    for (let i = 0; i < total; i += maxConcurrent) {
        const promises = [];
        for (let j = 0; j < maxConcurrent && (i + j) < total; j++) {
            const taskIndex = i + j + 1;
            const inputPath = allVideoPaths[i + j];
            
            const relativePath = path.relative(inputDir, inputPath);
            const relativeDir = path.dirname(relativePath);
            const finalOutputDir = path.join(outputDir, relativeDir);
            
            if (!fs.existsSync(finalOutputDir)) {
                fs.mkdirSync(finalOutputDir, { recursive: true });
            }

            const fileName = path.basename(inputPath);
            const outputPath = path.join(finalOutputDir, `${path.parse(fileName).name}_washed.mp4`);
            
            promises.push(washSingleVideo(inputPath, outputPath, options, taskIndex));
        }
        await Promise.all(promises);
    }

    return { success: true, message: `清洗流水线作业完毕！共处理 ${total} 个视频。` };
}

module.exports = { runPreProcessor };