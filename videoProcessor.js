const fs = require('fs');
const path = require('path');
const ffmpeg = require('fluent-ffmpeg');

let ffmpegPath = require('@ffmpeg-installer/ffmpeg').path;
let ffprobePath = require('@ffprobe-installer/ffprobe').path;

if (ffmpegPath.includes('app.asar')) {
    ffmpegPath = ffmpegPath.replace('app.asar', 'app.asar.unpacked');
}
if (ffprobePath.includes('app.asar')) {
    ffprobePath = ffprobePath.replace('app.asar', 'app.asar.unpacked');
}

ffmpeg.setFfmpegPath(ffmpegPath);
ffmpeg.setFfprobePath(ffprobePath);

function getFFmpegSafePath(p) {
    if (!p) return '';
    let safe = p.replace(/\\/g, '/');
    safe = safe.replace(/:/g, '\\:');
    safe = safe.replace(/'/g, "'\\\\\\''");
    return safe;
}

// ✨ 修复 1：精准提取真实画面时长，拒绝被音频长度欺骗
function getMediaInfo(filePath) {
    return new Promise((resolve, reject) => {
        ffmpeg.ffprobe(filePath, (err, metadata) => {
            if (err) return reject(new Error(`读取失败: ${err.message}`));
            const videoStream = metadata?.streams?.find(s => s.codec_type === 'video');
            
            let realDuration = 0;
            if (videoStream && videoStream.duration) {
                realDuration = parseFloat(videoStream.duration);
            } else if (videoStream && videoStream.tags && videoStream.tags.DURATION) {
                const parts = videoStream.tags.DURATION.split(':');
                if (parts.length === 3) realDuration = parseFloat(parts[0])*3600 + parseFloat(parts[1])*60 + parseFloat(parts[2]);
            } 
            if (!realDuration && metadata?.format?.duration) {
                realDuration = parseFloat(metadata.format.duration);
            }

            resolve({
                duration: realDuration || 0,
                width: videoStream ? videoStream.width : 0,
                height: videoStream ? videoStream.height : 0
            });
        });
    });
}

async function getMediaDuration(filePath) {
    try { const info = await getMediaInfo(filePath); return info.duration; } catch (e) { return 0; }
}

function shuffleArray(array) {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function resolveMediaFiles(inputPaths, extFilters) {
    let results = [];
    const pathsRaw = Array.isArray(inputPaths) ? inputPaths : [inputPaths];
    
    const paths = pathsRaw.map(p => {
        if (typeof p !== 'string') return p;
        try { 
            const parsed = JSON.parse(p); 
            return Array.isArray(parsed) ? parsed : p;
        } catch(e) {
            if (p.includes('👉')) return p.split('👉')[0].replace(/;$/, '').trim();
            return p.replace(/;$/, '').trim();
        }
    }).flat();

    const exts = Array.isArray(extFilters) ? extFilters : [extFilters];
    
    function walkSync(dir) {
        if (!dir) return;
        const cleanDir = typeof dir === 'string' ? dir.trim() : dir;
        if (!fs.existsSync(cleanDir)) return;
        try {
            const stat = fs.statSync(cleanDir);
            if (stat.isFile()) {
                const ext = path.extname(cleanDir).toLowerCase();
                if (exts.includes(ext) && !path.basename(cleanDir).startsWith('.') && stat.size > 500) {
                    results.push(cleanDir);
                }
            } else if (stat.isDirectory()) {
                fs.readdirSync(cleanDir).forEach(item => walkSync(path.resolve(cleanDir, item)));
            }
        } catch(e) {}
    }
    paths.forEach(p => p && walkSync(p));
    return [...new Set(results)];
}

const fileCache = {};
const deckState = {};

function drawCards(deckId, inputPaths, extFilters, count = 1) {
    if (!inputPaths) return [];
    
    const pathKey = JSON.stringify(inputPaths) + JSON.stringify(extFilters);
    if (!fileCache[pathKey]) {
        fileCache[pathKey] = resolveMediaFiles(inputPaths, extFilters);
    }
    const files = fileCache[pathKey];
    if (files.length === 0) return [];

    if (!deckState[deckId] || deckState[deckId].pathKey !== pathKey) {
        deckState[deckId] = {
            pathKey: pathKey,
            cards: shuffleArray([...files]),
            currentIndex: 0
        };
    }

    const deck = deckState[deckId];
    const drawn = [];
    for (let i = 0; i < count; i++) {
        if (deck.currentIndex >= deck.cards.length) {
            deck.cards = shuffleArray([...files]);
            deck.currentIndex = 0;
        }
        drawn.push(deck.cards[deck.currentIndex++]);
    }
    return drawn;
}

async function processVideoTask(videoSources, voicePath, bgmSources, outputDir, options = {}, index = 1) {
    const {
        bgmSpeedMin = 0.9, bgmSpeedMax = 1.2, bgmPitchMin = 0.95, bgmPitchMax = 1.15,
        engine = 'cpu', videoSpeedMin = 0.8, videoSpeedMax = 1.2, maxRotation = 0,
        bgmVolume = 0, voiceVolume = 1.0, masterVolume = 1.0, outputPrefix = 'video',
        badgeText = '热门小说', sideText = 'AI生成，仅供娱乐', sideTextLayout = 'vertical',
        bottomText = '故事纯属虚构，请勿模仿', subSize = 22, subMargin = 150,
        subColor = '#FFFFFF', srtPath = null, passedFontPath = null, 
        resolution = '720', stickerAlpha = 0.05, fitStrategy = 'blur',
        watermarkDir = null 
    } = options;

    const resW = resolution === '1080' ? 1080 : 720;
    const resH = resolution === '1080' ? 1920 : 1280;

    const publicDir = process.env.PUBLIC || 'C:\\Users\\Public';
    const badgeTxtPath = path.join(publicDir, `lj_badge_v${index}.txt`);
    const vertTxtPath = path.join(publicDir, `lj_vert_v${index}.txt`);
    const horizTxtPath = path.join(publicDir, `lj_horiz_v${index}.txt`);
    fs.writeFileSync(badgeTxtPath, badgeText || '', 'utf8');
    fs.writeFileSync(vertTxtPath, sideTextLayout === 'vertical' ? (sideText || '').split('').join('\n') : (sideText || ''), 'utf8');
    fs.writeFileSync(horizTxtPath, bottomText || '', 'utf8');

    const voiceFiles = drawCards('voice', voicePath, ['.mp3', '.wav', '.m4a'], 1);
    if (voiceFiles.length === 0) throw new Error(`❌ 找不到解说音频！`);
    const actualVoicePath = voiceFiles[0];
    const targetDuration = await getMediaDuration(actualVoicePath);

    let accDuration = 0;
    const selectedVideos = [];
    let failSafe = 0;

    const introPool = options.introVideoDir ? drawCards('intro', options.introVideoDir, ['.mp4', '.mov', '.avi'], options.introCount || 1) : [];
    
    const processItem = async (itemPath, isIntro) => {
        const d = await getMediaDuration(itemPath);
        if (d <= 0.5) return false; // 忽略极短的无效视频

        let trimStart = 0;
        let trimEnd = 0;
        let actualVidDuration = d;

        if (isIntro) {
            const reqTrimStart = parseFloat(options.introTrimStart) || 0;
            const reqTrimEnd = parseFloat(options.introTrimEnd) || 0;
            
            if (d > reqTrimStart + reqTrimEnd + 0.5) {
                trimStart = reqTrimStart;
                trimEnd = reqTrimEnd;
                actualVidDuration = d - trimStart - trimEnd;
            }
        }

        const speed = Number((Math.random() * (videoSpeedMax - videoSpeedMin) + videoSpeedMin).toFixed(2));
        selectedVideos.push({ 
            path: itemPath, 
            speed, 
            applyHflip: Math.random() > 0.5,
            trimStart,
            trimEnd,
            actualVidDuration
        });
        accDuration += actualVidDuration / speed;
        return true;
    };

    for (const p of introPool) {
        if (accDuration >= targetDuration) break;
        await processItem(p, true);
    }

    while (accDuration < targetDuration && failSafe < 1000) {
        failSafe++;
        const mainFile = drawCards('main', videoSources, ['.mp4', '.mov', '.avi'], 1)[0];
        if (!mainFile) break; 
        await processItem(mainFile, false);
    }

    const dateStr = `${String(new Date().getMonth() + 1).padStart(2, '0')}${String(new Date().getDate()).padStart(2, '0')}`;
    let finalOutputDir = outputDir;
    if (options.createSubFolder) finalOutputDir = path.join(outputDir, outputPrefix.replace(/[\\/:*?"<>|]/g, ""));
    if (!fs.existsSync(finalOutputDir)) fs.mkdirSync(finalOutputDir, { recursive: true });
    const outputPath = path.join(finalOutputDir, `${outputPrefix}_${dateStr}_${index}.mp4`);

    return new Promise(async (resolve, reject) => {
        const command = ffmpeg();
        let inputCount = 0;
        const inputLogMap = [];

        const vIndices = [];
        selectedVideos.forEach(v => { 
            // 🚀 终极绝杀1：在源头强行按30帧读取，掐断任何多余帧！
            command.input(v.path).inputOptions(['-an', '-thread_queue_size', '512', '-r', '30']);
            inputLogMap.push(`[Stream #${inputCount}] (底料/开头) -> ${v.path}`);
            vIndices.push(inputCount++); 
        });
        
        command.input(actualVoicePath).inputOptions(['-vn']);
        inputLogMap.push(`[Stream #${inputCount}] (解说) -> ${actualVoicePath}`);
        const vIdx = inputCount++;

        const bgmSpeed = Number((Math.random() * (bgmSpeedMax - bgmSpeedMin) + bgmSpeedMin).toFixed(2));
        const bgmPitch = Number((Math.random() * (bgmPitchMax - bgmPitchMin) + bgmPitchMin).toFixed(2));
        const newSampleRate = Math.round(44100 * bgmPitch); 
        const finalTempo = (bgmSpeed / bgmPitch).toFixed(4); 

        const bgms = drawCards('bgm', bgmSources, ['.mp3', '.wav', '.m4a'], 1);
        let bIdx = -1;
        let useAloop = false;
        let actualBgmDur = 0;

        if (bgms.length > 0) {
            const selBgm = bgms[0];
            actualBgmDur = await getMediaDuration(selBgm);
            const maxTempo = (parseFloat(bgmSpeedMax) || 1.2) / (parseFloat(bgmPitchMin) || 0.95);
            const minPossibleBgmDur = actualBgmDur / maxTempo;
            if (actualBgmDur > 0 && minPossibleBgmDur < targetDuration + 5) useAloop = true;
            
            command.input(selBgm).inputOptions(['-vn']);
            inputLogMap.push(`[Stream #${inputCount}] (BGM) -> ${selBgm}`);
            bIdx = inputCount++;
        }

        let wmIdx = -1;
        if (watermarkDir) {
            const wmFiles = drawCards('watermark', watermarkDir, ['.png'], 1);
            if (wmFiles.length > 0) {
                command.input(wmFiles[0]);
                inputLogMap.push(`[Stream #${inputCount}] (全屏水印) -> ${wmFiles[0]}`);
                wmIdx = inputCount++;
            }
        }

        const sIndices = [];
        if (options.stickerDir) {
            const count = Math.floor(Math.random() * 3) + 2;
            const sFiles = drawCards('sticker', options.stickerDir, ['.png', '.jpg', '.jpeg'], count);
            if (sFiles.length > 0) {
                for(let i = 0; i < sFiles.length; i++) {
                    command.input(sFiles[i]);
                    inputLogMap.push(`[Stream #${inputCount}] (贴纸) -> ${sFiles[i]}`);
                    sIndices.push(inputCount++);
                }
            }
        }

        const fg = [];
        const cIn = [];

        for (let i = 0; i < vIndices.length; i++) {
            const pts = (1 / selectedVideos[i].speed).toFixed(4);
            const start = selectedVideos[i].trimStart || 0;
            const end = selectedVideos[i].trimEnd || 0;
            
            let trimFilter = '';
            let origKeepDuration = selectedVideos[i].actualVidDuration;
            
            // 1. 原始裁剪
            if (start > 0 || end > 0) {
                origKeepDuration = selectedVideos[i].actualVidDuration - start - end;
                trimFilter = `trim=start=${start}:duration=${origKeepDuration.toFixed(3)},`;
            }
            
            // 2. 计算变速后的真实目标时长
            const finalDuration = (origKeepDuration * pts).toFixed(3);
            
            // 3. ⚔️ 终极杀招：断头台滤镜！必须放在 fps=30 后面！
            // 任凭 fps=30 怎么疯狂补帧，只要超过 finalDuration，全部一刀切掉！
            const cutFreezeFilter = `trim=start=0:duration=${finalDuration},setpts=PTS-STARTPTS`;
            
            // 🚀 性能核弹：前置降维
            let preScale = `,scale='min(${resW},iw)':'min(${resH},ih)':force_original_aspect_ratio=decrease:flags=fast_bilinear`;
            
            // 🚀 完美逻辑：原速裁剪 -> 变速 -> fps=30(产生定格) -> 断头台切掉定格 -> 缩放
            let filter = `[${vIndices[i]}:v]${trimFilter}setpts=(PTS-STARTPTS)*${pts},fps=30,${cutFreezeFilter}${preScale},format=rgba`;
            
            if (maxRotation > 0) filter += `,rotate=${(Math.random()*maxRotation*2-maxRotation).toFixed(2)}*PI/180:c=black`;

            if (fitStrategy === 'crop') {
                filter += `,scale='max(${resW},iw)':'max(${resH},ih)':flags=fast_bilinear,crop=${resW}:${resH}`;
            } else if (fitStrategy === 'blur') {
                filter += `,split[m${i}][b${i}];[b${i}]scale=100:100:flags=fast_bilinear,boxblur=10:5,scale=${resW}:${resH}:flags=fast_bilinear[bg${i}];[m${i}]scale=${resW}:${resH}:force_original_aspect_ratio=decrease:flags=fast_bilinear[fg${i}];[bg${i}][fg${i}]overlay=trunc((W-w)/2):trunc((H-h)/2):shortest=1`;
            } else {
                filter += `,scale=${resW}:${resH}:force_original_aspect_ratio=decrease:flags=fast_bilinear,pad=${resW}:${resH}:trunc((ow-iw)/2):trunc((oh-ih)/2)`;
            }

            filter += `,format=yuv420p,setsar=1${selectedVideos[i].applyHflip?',hflip':''}[v${i}]`;
            fg.push(filter);
            cIn.push(`[v${i}]`);
        }
        fg.push(`${cIn.join('')}concat=n=${vIndices.length}:v=1:a=0[rv]`);

        let curV = 'rv';

        if (wmIdx !== -1) {
            fg.push(`[${wmIdx}:v]scale=${resW}:${resH}:flags=fast_bilinear[wm_scaled]`);
            fg.push(`[rv][wm_scaled]overlay=0:0[w3]`);
            curV = 'w3';
        } else {
            let actualFontPath = passedFontPath;
            if (!actualFontPath || !fs.existsSync(actualFontPath)) {
                const fontCandidates = [
                    path.join(__dirname, 'simhei.ttf'), path.join(__dirname, '../simhei.ttf'),
                    'C:\\Windows\\Fonts\\simhei.ttf', 'C:\\Windows\\Fonts\\simkai.ttf', 'C:\\Windows\\Fonts\\msyh.ttf'
                ];
                for (const fp of fontCandidates) { if (fs.existsSync(fp)) { actualFontPath = fp; break; } }
            }

            let safeFontPath = actualFontPath;
            if (actualFontPath) {
                const safeDir = process.env.PUBLIC || process.env.TEMP || 'C:\\Users\\Public';
                safeFontPath = path.join(safeDir, 'lj_safe_font.ttf');
                try { if (!fs.existsSync(safeFontPath)) fs.copyFileSync(actualFontPath, safeFontPath); } 
                catch (e) { safeFontPath = actualFontPath; }
            }

            let font = safeFontPath ? safeFontPath.replace(/\\/g, '/').replace(/:/g, '\\:') : '';

            fg.push(`[rv]drawtext=textfile='${getFFmpegSafePath(badgeTxtPath)}':x=20:y=20:fontsize=${Math.round(resW/20)}:fontcolor=white:fontfile='${font}':box=1:boxcolor=black@0.5[w1]`);
            fg.push(`[w1]drawtext=textfile='${getFFmpegSafePath(vertTxtPath)}':x=w-tw-20:y=(h-th)/2:fontsize=${Math.round(resW/25)}:fontcolor=white:fontfile='${font}':borderw=2:bordercolor=black[w2]`);
            fg.push(`[w2]drawtext=textfile='${getFFmpegSafePath(horizTxtPath)}':x=(w-tw)/2:y=h-th-20:fontsize=${Math.round(resW/40)}:fontcolor=white:fontfile='${font}':borderw=2:bordercolor=black[w3]`);
            curV = 'w3';
        }

        const srt = srtPath && fs.existsSync(srtPath) ? srtPath : actualVoicePath.replace(/\.[^/.]+$/, '.srt');
        if (fs.existsSync(srt)) {
            const sFont = options.subFontName || 'Microsoft YaHei';
            const hexToAss = (hex) => {
                if (!hex) return '&H00FFFFFF&';
                hex = hex.replace('#', '');
                return `&H00${hex.substring(4,6)}${hex.substring(2,4)}${hex.substring(0,2)}&`;
            };
            const primaryColor = hexToAss(options.subColor || '#FFFFFF');
            const outlineColor = hexToAss(options.subOutlineColor || '#000000');
            const outlineWidth = options.subOutlineWidth || 1.5;

            fg.push(`[${curV}]subtitles=filename='${getFFmpegSafePath(srt)}':force_style='Fontname=${sFont},Fontsize=${subSize},MarginV=${subMargin},PrimaryColour=${primaryColor},OutlineColour=${outlineColor},Outline=${outlineWidth},BorderStyle=1'[w4]`);
            curV = 'w4';
        }

        sIndices.forEach((idx, i) => {
            let alpha = parseFloat(stickerAlpha);
            if (isNaN(alpha) || alpha < 0) alpha = 0.05;
            alpha = Math.max(0.01, alpha + (Math.random()*0.04-0.02)).toFixed(3);
            
            fg.push(`[${idx}:v]format=rgba,colorchannelmixer=aa=${alpha},scale=300:-2[stk${i}]`);
            fg.push(`[${curV}][stk${i}]overlay=x=trunc((W-w)*${Math.random().toFixed(2)}):y=trunc((H-h)*${Math.random().toFixed(2)})[vm${i}]`);
            curV = `vm${i}`;
        });

        fg.push(`[${curV}]format=yuv420p,scale=trunc(iw/2)*2:trunc(ih/2)*2[fv]`);

        fg.push(`[${vIdx}:a]asetpts=N/SR/TB,aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${voiceVolume}[av]`);
        
        if (bIdx !== -1) {
            const realBgmVol = Math.max(0, (bgmVolume + 100) / 100).toFixed(2);
            let loopStr = '';
            if (useAloop) {
                const loopSize = Math.ceil((actualBgmDur + 2) * 44100);
                loopStr = `aloop=loop=-1:size=${loopSize},`;
            }
            fg.push(`[${bIdx}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,${loopStr}volume=${realBgmVol},asetrate=${newSampleRate},atempo=${finalTempo}[ab]`);
        } else {
            fg.push(`anullsrc=r=44100:cl=stereo[ab]`);
        }
        
        const realMasterVol = (parseFloat(masterVolume) || 1.0) * 2.0;
        fg.push(`[av][ab]amix=inputs=2:duration=first,volume=${realMasterVol}[fa]`);

        const vEnc = engine === 'gpu' ? 'h264_nvenc' : 'libx264';
        const eOpts = engine === 'gpu' ? ['-preset','fast','-b:v','5000k'] : ['-preset','ultrafast','-crf','23'];

        command.complexFilter(fg).outputOptions(['-map','[fv]','-map','[fa]','-c:v',vEnc,'-r','30','-c:a','aac','-t',String(targetDuration), ...eOpts])
        .on('start', function(commandLine) {
            console.log(`\n================ ⚙️ 底层执行指令全览 ⚙️ ================`);
            console.log(commandLine);
            console.log(`========================================================\n`);
        })
        .on('progress', p => {
            if (p.timemark) {
                const parts = p.timemark.split(':'); 
                if (parts.length === 3) {
                    const currentSec = parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
                    let realPercent = (currentSec / targetDuration) * 100;
                    realPercent = Math.min(99, Math.max(0, realPercent));
                    console.log(`[Progress]||${index}||${Math.round(realPercent)}`);
                    return;
                }
            }
            if (p.percent) {
                console.log(`[Progress]||${index}||${Math.min(99, Math.max(0, Math.round(p.percent)))}`);
            }
        })
        .on('end', () => { 
            console.log(`[Progress]||${index}||100`);
            [badgeTxtPath, vertTxtPath, horizTxtPath].forEach(p => { if(fs.existsSync(p)) fs.unlinkSync(p); });
            resolve(outputPath); 
        })
        .on('error', e => reject(e)).save(outputPath);
    });
}

function refreshIntroCache() {
    if (deckState['intro']) {
        const pk = deckState['intro'].pathKey;
        if (fileCache[pk]) delete fileCache[pk];
        delete deckState['intro'];
    }
}

module.exports = { processVideoTask, getMediaDuration, refreshIntroCache };