/* 검강화게임 v35.16 - 핵심 게임 로직 */
/** --- 게임 버전 정보 --- */
        const GAME_VERSION = 'v35.16';

        /** --- 기본 탑재 퀴즈 (구구단) --- */
        const BUILTIN_DEFAULT_QUIZ_KEY = '__builtin_gugudan__';
        const BUILTIN_DEFAULT_QUIZ_NAME = '기본 문제 (구구단)';
        const BUILTIN_DEFAULT_QUIZ_DATA = {
            required: [
                { q: "구구단 필수 문제: 2 × 2 = ?", c1: "2", c2: "4", c3: "6", a: "2" }
            ],
            easy: [
                { q: "2 × 3 = ?", c1: "4", c2: "6", c3: "8", a: "2" }
            ],
            medium: [
                { q: "5 × 7 = ?", c1: "30", c2: "35", c3: "40", a: "2" }
            ],
            hard: [
                { q: "9 × 8 = ?", c1: "63", c2: "72", c3: "81", a: "2" }
            ]
        };

        /** --- 자동 탐색된 퀴즈 파일 목록 --- */
        let QUIZ_FILES = [];
        let selectedQuizFiles = [];
        const localQuizCache = {
            [BUILTIN_DEFAULT_QUIZ_KEY]: BUILTIN_DEFAULT_QUIZ_DATA
        }; // 로컬 파일 및 기본 내장 퀴즈 캐시

        function getQuizDisplayName(file) {
            if (file === BUILTIN_DEFAULT_QUIZ_KEY) return BUILTIN_DEFAULT_QUIZ_NAME;
            return String(file).replace(/^(?:\.\/)?quiz\//i, '').replace(/\.js$/i, '');
        }

        /** --- 퀴즈 폴더 상대 경로 (quiz 하위 폴더) --- */
        const QUIZ_FOLDER = 'quiz';
        const QUIZ_DIR = `./${QUIZ_FOLDER}/`;

        /** --- quiz 폴더 내 JS 파일 자동 탐색 (GitHub Pages API -> 디렉터리 인덱스 순) --- */
        async function discoverQuizFiles() {
            const excluded = new Set(['qrcode.min.js', 'game.js', 'swords-data.js']);

            // 1) GitHub Pages 환경: GitHub REST API로 quiz 폴더 내 .js 파일 조회
            if (window.location.hostname.endsWith('.github.io')) {
                const owner = window.location.hostname.split('.')[0];
                const rawParts = window.location.pathname
                    .split('/')
                    .filter(Boolean)
                    .map(p => {
                        try { return decodeURIComponent(p); } catch (e) { return p; }
                    });
                if (rawParts.length > 0 && /\.(html?|php)$/i.test(rawParts[rawParts.length - 1])) {
                    rawParts.pop();
                }

                const candidates = [];
                if (rawParts.length > 0) {
                    candidates.push({ repo: rawParts[0], dir: rawParts.slice(1).join('/') });
                }
                candidates.push({ repo: window.location.hostname, dir: rawParts.join('/') });

                for (const c of candidates) {
                    const targetDir = c.dir ? `${c.dir}/${QUIZ_FOLDER}` : QUIZ_FOLDER;
                    const encodedDir = '/' + targetDir.split('/').map(encodeURIComponent).join('/');
                    const urls = [
                        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(c.repo)}/contents${encodedDir}`,
                        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(c.repo)}/contents${encodedDir}?ref=gh-pages`
                    ];
                    for (const apiUrl of urls) {
                        try {
                            const res = await fetch(apiUrl, { cache: 'no-store' });
                            if (!res.ok) continue;
                            const items = await res.json();
                            if (Array.isArray(items)) {
                                const jsFiles = items
                                    .filter(item => item.type === 'file' && /\.js$/i.test(item.name) && !excluded.has(item.name.toLowerCase()))
                                    .map(item => ({ name: item.name.replace(/\.js$/i, ''), file: item.name }));
                                if (jsFiles.length > 0) return jsFiles;
                            }
                        } catch (e) { /* 다음 후보 시도 */ }
                    }
                }
            }

            // 2) 일반 웹 서버 / 로컬 서버 환경: quiz 폴더 목록(./quiz/) HTML 파싱
            if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
                try {
                    const res = await fetch(QUIZ_DIR, { cache: 'no-store' });
                    if (res.ok) {
                        const text = await res.text();
                        const doc = new DOMParser().parseFromString(text, 'text/html');
                        const links = Array.from(doc.querySelectorAll('a[href]'));
                        const found = [];
                        const seen = new Set();
                        links.forEach(a => {
                            let href = a.getAttribute('href') || '';
                            if (/^https?:\/\//i.test(href) || href.startsWith('..') || href.startsWith('#')) return;
                            href = href.split('?')[0].split('#')[0];
                            if (/\.js$/i.test(href)) {
                                const file = decodeURIComponent(href.replace(/^\.\//, '').split('/').pop());
                                if (file && !excluded.has(file.toLowerCase()) && !seen.has(file)) {
                                    seen.add(file);
                                    found.push({ name: file.replace(/\.js$/i, ''), file });
                                }
                            }
                        });
                        if (found.length > 0) return found;
                    }
                } catch (e) { /* 폴백 */ }
            }

            return null;
        }

                        function renderQuizCheckboxes(options, checkedFiles) {
            const listEl = document.getElementById('quiz-checkbox-list');
            listEl.innerHTML = '';
            if (options.length === 0) {
                listEl.innerHTML = '<span style="color:#7f8c8d; font-size:0.95rem;">표시할 퀴즈 파일이 없습니다. [📂 파일 선택]으로 .js 파일을 불러오세요.</span>';
                return;
            }
            options.forEach(item => {
                const label = document.createElement('label');
                label.className = 'quiz-checkbox-item';
                const cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.value = item.file;
                cb.checked = checkedFiles.includes(item.file);
                cb.onchange = onQuizSelectChange;
                label.appendChild(cb);
                label.appendChild(document.createTextNode(item.name));
                listEl.appendChild(label);
            });
        }

        function handleLocalQuizFiles(event) {
            const files = Array.from(event.target.files || []).filter(f => /\.js$/i.test(f.name));
            if (files.length === 0) return;

            let loaded = 0;
            files.forEach(fileObj => {
                const reader = new FileReader();
                reader.onload = (e) => {
                    try {
                        const code = e.target.result;
                        const data = new Function(code + '; return typeof quizData !== "undefined" ? quizData : null;')();
                        if (data && typeof data === 'object') {
                            localQuizCache[fileObj.name] = data;
                            if (!QUIZ_FILES.some(item => item.file === fileObj.name)) {
                                QUIZ_FILES.push({ name: fileObj.name.replace(/\.js$/i, ''), file: fileObj.name });
                            }
                            if (!selectedQuizFiles.includes(fileObj.name)) {
                                selectedQuizFiles.push(fileObj.name);
                            }
                        }
                    } catch (err) {
                        console.error(err);
                    } finally {
                        loaded++;
                        if (loaded === files.length) {
                            renderQuizCheckboxes(QUIZ_FILES, selectedQuizFiles);
                            loadQuizScripts(selectedQuizFiles);
                        }
                    }
                };
                reader.readAsText(fileObj, 'utf-8');
            });
            event.target.value = '';
        }

        /** --- 동적 퀴즈 다중 로드 및 QR 공유 로직 --- */
        async function initQuizSelector() {
            const statusEl = document.getElementById('quiz-load-status');
            statusEl.style.color = '#f39c12';
            statusEl.innerText = '🔍 quiz 폴더 내 퀴즈 파일(.js)을 탐색 중...';

            // URL 파라미터(?quiz=파일1.js&quiz=파일2.js 또는 기존 ?quiz=파일1.js,파일2.js) 확인
            const params = new URLSearchParams(window.location.search);
            const urlQuizList = params.getAll('quiz').map(v => v.trim()).filter(Boolean);

            const titleBoxEl = document.getElementById('title-box');
            if (urlQuizList.length > 0) {
                // QR 링크(?quiz=...)로 접속한 학생용 화면에서는 단원 선택 영역 숨김 (게임 방법 안내는 표시)
                if (titleBoxEl) titleBoxEl.classList.remove('teacher-mode');
                const selectBox = document.getElementById('quiz-select-box');
                if (selectBox) selectBox.style.display = 'none';
                const initialFiles = [];
                urlQuizList.forEach(entry => {
                    // 파일명에 쉼표(,)가 포함되어도 깨지지 않도록 .js 뒤의 쉼표만 구분자로 분리
                    const parts = entry.split(/(?<=\.js)\s*,\s*/i).map(f => f.trim()).filter(Boolean);
                    initialFiles.push(...parts);
                });
                QUIZ_FILES = initialFiles.map(file => ({ name: getQuizDisplayName(file), file }));
                selectedQuizFiles = initialFiles;
                loadQuizScripts(selectedQuizFiles);
                return;
            }

            // 기본 주소(교사용) 접속 시 게임 방법 안내 숨김 & 퀴즈 선택 창 확대
            if (titleBoxEl) titleBoxEl.classList.add('teacher-mode');

            // 기본 주소(교사용) 접속 시 같은 폴더 내 .js 파일 자동 탐색
            const discovered = await discoverQuizFiles();
            const builtinEntry = { name: BUILTIN_DEFAULT_QUIZ_NAME, file: BUILTIN_DEFAULT_QUIZ_KEY };
            if (discovered && discovered.length > 0) {
                QUIZ_FILES = [builtinEntry, ...discovered];
                const initialFiles = [discovered[0].file];
                renderQuizCheckboxes(QUIZ_FILES, initialFiles);
                selectedQuizFiles = initialFiles;
                loadQuizScripts(selectedQuizFiles);
            } else {
                // 외부 .js 자동 탐색 불가(로컬 실행 등) 시 기본 내장 구구단 문제 자동 로드 + 파일 선택 버튼 표시
                const localBtn = document.getElementById('btn-local-files');
                if (localBtn) localBtn.style.display = 'inline-block';
                QUIZ_FILES = [builtinEntry];
                selectedQuizFiles = [BUILTIN_DEFAULT_QUIZ_KEY];
                renderQuizCheckboxes(QUIZ_FILES, selectedQuizFiles);
                loadQuizScripts(selectedQuizFiles);
            }
        }

        function onQuizSelectChange() {
            const checked = Array.from(document.querySelectorAll('#quiz-checkbox-list input[type="checkbox"]:checked'))
                .map(cb => cb.value);
            selectedQuizFiles = checked;
            loadQuizScripts(selectedQuizFiles);
        }

        function loadSingleScript(filename) {
            if (localQuizCache[filename]) {
                return Promise.resolve(localQuizCache[filename]);
            }
            return new Promise((resolve, reject) => {
                const oldScript = document.getElementById('dynamic-quiz-script');
                if (oldScript) oldScript.remove();
                window.quizData = null;

                const script = document.createElement('script');
                script.id = 'dynamic-quiz-script';
                const quizPath = (filename.startsWith('./') || filename.startsWith('../') || filename.startsWith('/') || filename.startsWith(QUIZ_FOLDER + '/')) ? filename : (QUIZ_DIR + filename);
                script.src = encodeURI(quizPath) + '?v=' + Date.now();
                script.onload = () => {
                    if (window.quizData && typeof window.quizData === 'object') {
                        resolve(window.quizData);
                    } else {
                        reject(new Error(`'${filename}' 내부에 quizData 객체가 없습니다.`));
                    }
                };
                script.onerror = () => reject(new Error(`'${filename}' 파일을 찾을 수 없습니다.`));
                document.head.appendChild(script);
            });
        }

        async function loadQuizScripts(filenames) {
            const statusEl = document.getElementById('quiz-load-status');
            const startBtn = document.getElementById('start-game-btn');

            if (!filenames || filenames.length === 0) {
                window.quizData = null;
                statusEl.style.color = '#c0392b';
                statusEl.innerText = '❌ 최소 1개 이상의 단원을 선택하세요.';
                startBtn.disabled = true;
                return;
            }

            statusEl.style.color = '#f39c12';
            statusEl.innerText = `⏳ ${filenames.length}개 단원 불러오는 중...`;
            startBtn.disabled = true;

            const merged = { easy: [], medium: [], hard: [], required: {}, requiredByUnit: [] };
            const loadedNames = [];
            const failedNames = [];

            for (const file of filenames) {
                try {
                    const data = await loadSingleScript(file);
                    const unitName = getQuizDisplayName(file);
                    const unitReqList = [];
                    const unitSeen = new Set();
                    const pushUnitReq = (q) => {
                        if (q && q.q && !unitSeen.has(q.q)) {
                            unitSeen.add(q.q);
                            unitReqList.push({ ...q, difficulty: q.c1 ? 'medium' : 'easy', unitName });
                        }
                    };

                    if (Array.isArray(data.easy)) merged.easy.push(...data.easy);
                    if (Array.isArray(data.medium)) merged.medium.push(...data.medium);
                    if (Array.isArray(data.hard)) merged.hard.push(...data.hard);

                    if (data.required) {
                        if (Array.isArray(data.required)) {
                            if (!merged.required._list) merged.required._list = [];
                            data.required.filter(q => q && q.q).forEach(q => {
                                merged.required._list.push(q);
                                pushUnitReq(q);
                            });
                        } else if (typeof data.required === 'object') {
                            Object.keys(data.required).forEach(k => {
                                if (!merged.required[k]) merged.required[k] = [];
                                const val = data.required[k];
                                if (Array.isArray(val)) {
                                    val.filter(q => q && q.q).forEach(q => {
                                        merged.required[k].push(q);
                                        pushUnitReq(q);
                                    });
                                } else if (val && val.q) {
                                    merged.required[k].push(val);
                                    pushUnitReq(val);
                                }
                            });
                        }
                    }
                    merged.requiredByUnit.push({ unitName, questions: unitReqList });
                    loadedNames.push(unitName);
                } catch (err) {
                    failedNames.push(file);
                }
            }

            if (loadedNames.length > 0) {
                window.quizData = merged;
                const labelText = loadedNames.join(', ');
                statusEl.style.color = failedNames.length > 0 ? '#f39c12' : '#27ae60';
                statusEl.innerText = failedNames.length > 0
                    ? `⚠️ '${labelText}' 로드 완료 (실패: ${failedNames.join(', ')})`
                    : `✅ '${labelText}' 퀴즈 로드 완료!`;
                const quizBadgeEl = document.getElementById('active-quiz-badge');
                if (quizBadgeEl) {
                    quizBadgeEl.innerText = `📚 ${labelText}`;
                    quizBadgeEl.title = `현재 단원: ${labelText}`;
                }
                startBtn.disabled = false;
                if (typeof loadLocalGameState === 'function') loadLocalGameState();
                if (typeof updateTierLockUI === 'function') updateTierLockUI();
                addLog(`📚 [${labelText}] 문제 데이터를 불러왔습니다.`, "c-s");
            } else {
                window.quizData = null;
                statusEl.style.color = '#c0392b';
                statusEl.innerText = `❌ 선택한 파일을 찾을 수 없습니다. (${failedNames.join(', ')})`;
            }
        }

        function getShareUrl() {
            const baseUrl = window.location.origin + window.location.pathname;
            const query = selectedQuizFiles.map(f => `quiz=${encodeURIComponent(f)}`).join('&');
            return `${baseUrl}?${query}`;
        }

        function openQrModal() {
            if (selectedQuizFiles.length === 0) {
                alert("공유할 단원을 최소 1개 이상 선택하세요.");
                return;
            }
            const shareUrl = getShareUrl();
            const displayName = selectedQuizFiles.map(f => getQuizDisplayName(f)).join(', ');
            document.getElementById('qr-modal-title').innerText = `📱 [${displayName}] QR 공유`;

            const qrBox = document.getElementById('qr-code-box');
            qrBox.innerHTML = '';
            const qrSize = Math.min(340, Math.max(240, window.innerWidth - 110));
            new QRCode(qrBox, {
                text: shareUrl,
                width: qrSize,
                height: qrSize,
                colorDark: "#2c3e50",
                colorLight: "#ffffff",
                correctLevel: QRCode.CorrectLevel.M
            });

            document.getElementById('qr-modal').style.display = 'flex';
        }

        function closeQrModal() {
            document.getElementById('qr-modal').style.display = 'none';
        }

        function copyShareUrl() {
            const shareUrl = getShareUrl();
            navigator.clipboard.writeText(shareUrl).then(() => {
                alert("공유 주소가 복사되었습니다!\n" + shareUrl);
            }).catch(() => {
                prompt("아래 주소를 복사하세요:", shareUrl);
            });
        }

        /** --- WEB AUDIO API 효과음 엔진 --- */
        let audioCtx = null;
        let soundEnabled = true;

        function getAudioCtx() {
            if (!audioCtx) {
                const AudioContextClass = window.AudioContext || window.webkitAudioContext;
                if (AudioContextClass) audioCtx = new AudioContextClass();
            }
            if (audioCtx && audioCtx.state === 'suspended') {
                audioCtx.resume();
            }
            return audioCtx;
        }

        function toggleSound() {
            soundEnabled = !soundEnabled;
            const btn = document.getElementById('sound-btn');
            if (btn) btn.innerHTML = soundEnabled ? '<span class="hud-ico">🔊</span><span class="hud-lbl">효과음</span>' : '<span class="hud-ico">🔇</span><span class="hud-lbl">음소거</span>';
        }

        /** --- 다크모드 / 라이트모드 전환 (v35.16) --- */
        const THEME_STORAGE_KEY = 'sword_ui_theme_v1';
        function applyTheme(theme) {
            const isLight = theme === 'light';
            document.documentElement.classList.toggle('light-mode', isLight);
            document.body.classList.toggle('light-mode', isLight);
            const hudBtn = document.getElementById('theme-toggle-btn');
            if (hudBtn) {
                hudBtn.innerHTML = isLight
                    ? '<span class="hud-ico">🌙</span><span class="hud-lbl">다크</span>'
                    : '<span class="hud-ico">☀️</span><span class="hud-lbl">라이트</span>';
            }
            const titleBtn = document.getElementById('title-theme-btn');
            if (titleBtn) {
                titleBtn.innerText = isLight ? '🌙 다크모드' : '☀️ 라이트모드';
            }
            const metaTheme = document.querySelector('meta[name="theme-color"]');
            if (metaTheme) metaTheme.setAttribute('content', isLight ? '#edf2ff' : '#0b1026');
        }

        function toggleTheme() {
            const nextTheme = document.body.classList.contains('light-mode') ? 'dark' : 'light';
            applyTheme(nextTheme);
            try { localStorage.setItem(THEME_STORAGE_KEY, nextTheme); } catch (e) { /* 무시 */ }
        }

        function initTheme() {
            let saved = 'dark';
            try {
                const v = localStorage.getItem(THEME_STORAGE_KEY);
                if (v === 'light' || v === 'dark') saved = v;
            } catch (e) { /* 무시 */ }
            applyTheme(saved);
        }

        function playTone(freq, type, startTime, duration, volume = 0.25, slideTo = null) {
            const ctx = getAudioCtx();
            if (!ctx) return;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, startTime);
            if (slideTo) {
                osc.frequency.exponentialRampToValueAtTime(slideTo, startTime + duration);
            }
            gain.gain.setValueAtTime(volume, startTime);
            gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(startTime);
            osc.stop(startTime + duration);
        }

        function playNoise(startTime, duration, volume = 0.25, filterFreq = 1000) {
            const ctx = getAudioCtx();
            if (!ctx) return;
            const bufferSize = Math.floor(ctx.sampleRate * duration);
            const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) {
                data[i] = Math.random() * 2 - 1;
            }
            const noise = ctx.createBufferSource();
            noise.buffer = buffer;
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(filterFreq, startTime);
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(volume, startTime);
            gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
            noise.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            noise.start(startTime);
            noise.stop(startTime + duration);
        }

        function playSfx(type) {
            if (!soundEnabled) return;
            const ctx = getAudioCtx();
            if (!ctx) return;
            const now = ctx.currentTime;

            if (type === 'HAMMER') {
                // 공중 부양 & 빛 응축 강화 차징음
                playTone(320, 'sine', now, 0.22, 0.22, 880);
                playTone(540, 'triangle', now + 0.03, 0.19, 0.14, 1320);
            } else if (type === 'GREAT') {
                // 대성공: 화려한 상승 아르페지오 팡파레
                [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
                    playTone(f, 'triangle', now + i * 0.065, 0.28, 0.25);
                    playTone(f * 2, 'sine', now + i * 0.065, 0.2, 0.08);
                });
            } else if (type === 'SUCCESS') {
                // 성공: 경쾌한 2단 상승음
                playTone(523.25, 'sine', now, 0.14, 0.24);
                playTone(783.99, 'triangle', now + 0.09, 0.24, 0.26);
            } else if (type === 'MAINTAIN') {
                // 유지: 담담한 둔탁음
                playTone(330, 'sine', now, 0.12, 0.18, 310);
                playTone(310, 'sine', now + 0.1, 0.12, 0.14, 295);
            } else if (type === 'FAIL' || type === 'DOWNGRADE') {
                // 실패 / 파괴 완화: 하강하는 아쉬운 효과음
                playTone(340, 'sawtooth', now, 0.16, 0.16, 260);
                playTone(250, 'sawtooth', now + 0.13, 0.25, 0.18, 150);
            } else if (type === 'DESTROY') {
                // 파괴: 깨지는 파열음 + 깊은 저음 붕괴
                playNoise(now, 0.45, 0.38, 2200);
                playTone(200, 'sawtooth', now, 0.45, 0.28, 45);
                playTone(110, 'square', now + 0.05, 0.35, 0.2, 35);
            } else if (type === 'RESCUE') {
                // 파괴 구원: 영웅적인 상승 화음 팡파레
                [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => {
                    playTone(f, 'triangle', now + i * 0.055, 0.32, 0.24);
                    playTone(f * 1.5, 'sine', now + i * 0.055, 0.2, 0.08);
                });
            } else if (type === 'CRACK') {
                // 균열 파열음 (파괴 직전 페이크)
                playNoise(now, 0.16, 0.28, 3200);
                playTone(620, 'sawtooth', now, 0.09, 0.18, 190);
                playTone(1480, 'triangle', now + 0.03, 0.08, 0.14, 520);
            } else if (type === 'TIME_STOP') {
                // 파편 시간 정지 효과음 (묵직한 저음 드롭 + 정지 차임)
                playTone(260, 'sine', now, 0.28, 0.3, 48);
                playTone(1320, 'triangle', now + 0.02, 0.22, 0.12, 980);
                playNoise(now, 0.12, 0.16, 700);
            } else if (type === 'COIN_TOSS') {
                // 동전 튕기는 맑은 금속음 (팅~!)
                playTone(1560, 'sine', now, 0.24, 0.22, 2340);
                playTone(2340, 'triangle', now + 0.04, 0.35, 0.14, 1980);
                playTone(3120, 'sine', now + 0.08, 0.28, 0.08, 2800);
            } else if (type === 'EMERGENCY') {
                // 긴급 퀴즈 발동 경보음
                playTone(880, 'square', now, 0.12, 0.14);
                playTone(660, 'square', now + 0.13, 0.12, 0.14);
                playTone(880, 'square', now + 0.26, 0.16, 0.16);
            }
        }

        /** --- GAME STATE --- */
        let currentLevel = 0;
        let gold = 0;
        let inventory = [null, null, null];
        let dispatchedSword = null; // { level, route } | null
        let dispatchElapsedMs = 0;
        let isOfferingMode = false;
        let offeredInvIdx = null;
        let currentRoute = 'basic'; // 'basic' | 'dongryul' | 'anime' | 'club' | 'club2' (Lv.11~40 분기)
        let animeRouteUnlocked = false;
        const ANIME_ROUTE_UNLOCK_COST = 3000;
        let clubRouteUnlocked = false;
        let club2RouteUnlocked = false;
        const CLUB_ROUTE_UNLOCK_COST = 2000;
        const CLUB_ROUTE_LOCKED = false; // 동아리루트A·B(11~36강 SVG) 해금 완료
        let unlockedLevels = new Set([0]);
        let unlockedRouteLevels = { basic: new Set(), dongryul: new Set(), anime: new Set(), club: new Set(), club2: new Set() };
        function getInvLevel(slot) {
            if (slot === null || slot === undefined) return null;
            return typeof slot === 'object' ? slot.level : slot;
        }
        function getInvRoute(slot) {
            if (slot === null || slot === undefined) return 'basic';
            return typeof slot === 'object' ? (slot.route || 'basic') : 'basic';
        }
        function unlockSwordRecord(lvl, route = currentRoute) {
            unlockedLevels.add(lvl);
            if (lvl >= 11 && lvl <= 40) {
                const rKey = (route === 'dongryul' || route === 'anime' || route === 'club' || route === 'club2') ? route : 'basic';
                unlockedRouteLevels[rKey].add(lvl);
            }
        }
        let sacrificedLevel = 0;
        let totalCorrectAnswers = 0;
        let playerStats = {
            enhanceCount: 0,
            greatCount: 0,
            successCount: 0,
            maintainCount: 0,
            failCount: 0,
            destroyCount: 0,
            rescueCount: 0,
            rescueHelperCount: 0,
            rescueQuizCount: 0,
            rescueCoinCount: 0,
            problemsSolved: 0,
            freeGoldClicks: 0,
            itemsUsed: 0,
            totalGoldEarned: 0
        };
        let unlockedTiers = new Set();
        let solvedRequiredQs = new Set();
        const TIER_GATES = [
            { cap: 0, unlockLevel: 0, name: "0단계 필수 관문" },
            { cap: 5, unlockLevel: 5, name: "5단계 필수 관문" },
            { cap: 10, unlockLevel: 10, name: "10단계 필수 관문" },
            { cap: 15, unlockLevel: 15, name: "15단계 필수 관문" },
            { cap: 20, unlockLevel: 20, name: "20단계 필수 관문" },
            { cap: 25, unlockLevel: 25, name: "25단계 필수 관문" },
            { cap: 30, unlockLevel: 30, name: "30단계 필수 관문" },
            { cap: 35, unlockLevel: 35, name: "35단계 필수 관문" }
        ];
        let isRequiredQuiz = false;
        let pendingUnlockTier = null;
        let pendingRequiredUnit = null;
        let isRescueQuiz = false;
        let isReviewQuiz = false;
        let reviewRewardPending = false;
        let wrongQuizList = []; // 오답 노트 저장 (최대 30문제)
        let rescueQuizResolved = false;
        let rescueQuizSubmitted = false;
        let rescueQuizTimerId = null;
        let rescueQuizEndTime = 0;
        const RESCUE_QUIZ_DURATION_MS = 30000;
        const RESCUE_HELPER_PROB = 0.10;
        const RESCUE_QUIZ_PROB = 0.30;
        const RESCUE_COIN_PROB = 0.10;
        let rescueCoinState = 'IDLE'; // 'IDLE' | 'READY' | 'TOSSING' | 'DONE'
        let rescueCoinOutcomeSaved = null;
        let rescueCoinTimeoutId = null;
        const ROUTE_RESCUE_HELPERS = {
            basic: {
                name: '전설의 대장장이',
                title: '전설의 대장장이 난입!',
                badge: '⚔️ 기본루트 조력자',
                badgeBg: '#2980b9',
                icon: '⚒️🔥',
                quotes: [
                    '잠깐! 이 검은 아직 꺾일 운명이 아니다!',
                    '내 모루 위에서 부서지게 둘 순 없지! 내가 잡아주마!',
                    '불꽃은 아직 꺼지지 않았다! 다시 한번 두드려 봐라!'
                ]
            },
            dongryul: {
                name: '설악중 서동율',
                title: '설악중 서동율의 가호 발동!',
                badge: '✨ 동율루트 · 설악중 서동율',
                badgeBg: '#8e44ad',
                icon: '✨🛡️',
                quotes: [
                    '서동율의 가호가 함께합니다! 검의 파괴를 막아냈습니다!',
                    '잠깐! 설악중 서동율의 가호가 이 검을 지켜냈습니다!',
                    '걱정 마! 서동율의 가호가 함께하는 한 이 검은 부서지지 않아!'
                ]
            },
            anime: {
                name: '애니 속 의문의 조력자',
                title: '운명의 명장면 발동!',
                badge: '🎬 애니루트 조력자',
                badgeBg: '#e74c3c',
                icon: '🎬⚡',
                quotes: [
                    '포기하면 그 순간이 바로 강화 종료예요...',
                    '전집중, 복구의 호흡 제1형! 검의 파괴를 무효화했다!',
                    '네가 믿는 나를 믿어! 이 검은 절대 부서지지 않아!',
                    '영역 전개 — [파괴 무효화]!',
                    '일어나라... 산산조각 날 뻔한 검이여!'
                ]
            },
            club: {
                name: '설악중 동아리A 부원들',
                title: '동아리A 부원들 긴급 지원!',
                badge: '🎨 동아리루트A 조력자',
                badgeBg: '#27ae60',
                icon: '🎨🛡️',
                quotes: [
                    '잠깐! 동아리A가 정성껏 그린 검이 부서지면 안 되지!',
                    '동아리A 긴급 스케치 보수 완료! 파괴를 막아냈다!',
                    '포기하지 마! 동아리A 단합의 힘으로 검을 지켜냈다!'
                ]
            },
            club2: {
                name: '설악중 동아리B 부원들',
                title: '동아리B 부원들 긴급 지원!',
                badge: '🎨 동아리루트B 조력자',
                badgeBg: '#16a085',
                icon: '🎨✨',
                quotes: [
                    '잠깐! 동아리B의 걸작이 여기서 부서질 순 없지!',
                    '동아리B 긴급 수리 팀 투입! 파괴를 무효화했다!',
                    '포기하지 마! 동아리B의 상상력으로 검을 지켜냈다!'
                ]
            }
        };
        
        let items = { success: 3, fail: 3, protect: 3, downgrade: 3 };
        let activeItems = { success: false, fail: false, protect: false, downgrade: false };
        
        let isAnimating = false;
        let lastTime = 0;
        
        const canvas = document.getElementById('gameCanvas');
        const ctx = canvas.getContext('2d');
        const btnEnhance = document.getElementById('enhance-btn');
        const logContainer = document.getElementById('log-container');
        const probList = document.getElementById('prob-list');

        let hammerState = 'IDLE'; 
        let hammerAngle = 0;
        let enhanceChargeElapsed = 0;
        const ENHANCE_CHARGE_DURATION = 230; // 기존 망치 애니메이션(약 14프레임)과 동일한 230ms
        let hitEffectTime = 0;
        let hitEffectMaxTime = 350;
        let hitEffectResult = '';
        let targetLevel = 0;
        let suspenseTime = 0;
        let suspenseDuration = 1500;
        let wasSuspense = false;
        let rescueAnimElapsed = 0;
        let rescueAnimDuration = 1050;
        let rescueAnimStage2Played = false;
        let rescueCracks = [];
        let rescueSparkles = [];
        let rescueShards = [];

        let quizStreak = 0;
        let quizTotalAnswered = 0;
        let quizTotalCorrect = 0;
        const QUIZ_ACCURACY_MIN_QUESTIONS = 10;
        let wrongRevealTimerId = null;
        let activeBuffs = { success: 0, fail_reduce: 0 };
        let maintainStreak = 0;
        let failStreak = 0;
        let freeEnhanceCount = 0;
        let isFever = false;
        let feverTime = 0;
        let feverCooldown = 0;

        /** --- LOCAL AUTO-SAVE (1시간 후 자동 만료) --- */
        const LOCAL_SAVE_TTL_MS = 60 * 60 * 1000; // 1시간 (3,600,000ms)
        let saveTimeout = null;
        let lastLoadedSaveKey = null;

        function getLocalSaveKey() {
            const unitKey = (Array.isArray(selectedQuizFiles) && selectedQuizFiles.length > 0)
                ? selectedQuizFiles.slice().sort().join(',')
                : 'default';
            return 'sword_game_autosave_' + unitKey;
        }

        function triggerAutoSave(immediate = false) {
            reportLiveStatus(pendingLiveAction || '활동 중', false);
            if (typeof window.saveGameState !== 'function') return;
            if (saveTimeout) clearTimeout(saveTimeout);
            if (immediate) {
                window.saveGameState(false);
            } else {
                saveTimeout = setTimeout(() => {
                    window.saveGameState(true);
                }, 400);
            }
        }

        window.saveGameState = function(showIndicator = true) {
            try {
                const payload = {
                    savedAt: Date.now(),
                    expiresAt: Date.now() + LOCAL_SAVE_TTL_MS,
                    state: window.getGameState()
                };
                localStorage.setItem(getLocalSaveKey(), JSON.stringify(payload));
                if (showIndicator && typeof window.showSaveIndicator === 'function') {
                    window.showSaveIndicator();
                }
            } catch (e) {
                // 시크릿 모드 또는 저장 공간 제한 시 조용히 무시
            }
        };

        function loadLocalGameState() {
            try {
                const key = getLocalSaveKey();
                if (lastLoadedSaveKey === key) return false;
                lastLoadedSaveKey = key;

                const raw = localStorage.getItem(key);
                if (!raw) return false;

                const parsed = JSON.parse(raw);
                if (!parsed || !parsed.state || !parsed.expiresAt) {
                    localStorage.removeItem(key);
                    return false;
                }
                if (Date.now() > parsed.expiresAt) {
                    localStorage.removeItem(key);
                    addLog("⏱️ 이전 자동 저장 기록이 1시간이 지나 만료되어 새로 시작합니다.", "c-m");
                    return false;
                }

                window.applyLoadedState(parsed.state);
                const remainMin = Math.max(1, Math.ceil((parsed.expiresAt - Date.now()) / 60000));
                addLog(`💾 이전 진행 기록을 자동으로 불러왔습니다! (약 ${remainMin}분 후 자동 만료)`, "c-s");
                return true;
            } catch (e) {
                return false;
            }
        }

        function clearLocalGameState() {
            try {
                localStorage.removeItem(getLocalSaveKey());
            } catch (e) {}
        }

        window.getGameState = function() {
            return {
                currentLevel,
                currentRoute,
                animeRouteUnlocked,
                clubRouteUnlocked,
                club2RouteUnlocked,
                gold,
                inventory,
                dispatchedSword,
                unlockedLevels: Array.from(unlockedLevels),
                unlockedRouteLevels: {
                    basic: Array.from(unlockedRouteLevels.basic),
                    dongryul: Array.from(unlockedRouteLevels.dongryul),
                    anime: Array.from(unlockedRouteLevels.anime),
                    club: Array.from(unlockedRouteLevels.club),
                    club2: Array.from(unlockedRouteLevels.club2)
                },
                items,
                sacrificedLevel,
                totalCorrectAnswers,
                recentQuestions,
                unlockedTiers: Array.from(unlockedTiers),
                solvedRequiredQs: Array.from(solvedRequiredQs),
                activeBuffs,
                quizStreak,
                quizTotalAnswered,
                quizTotalCorrect,
                maintainStreak,
                failStreak,
                freeEnhanceCount,
                wrongQuizList,
                playerStats,
                totalGoldEarned: playerStats.totalGoldEarned
            };
        };

        window.applyLoadedState = function(state) {
            currentLevel = state.currentLevel ?? 0;
            const validLoadedRoute = (state.currentRoute === 'dongryul' || state.currentRoute === 'anime' || (!CLUB_ROUTE_LOCKED && (state.currentRoute === 'club' || state.currentRoute === 'club2')));
            currentRoute = validLoadedRoute ? state.currentRoute : 'basic';
            animeRouteUnlocked = Boolean(state.animeRouteUnlocked || currentRoute === 'anime');
            clubRouteUnlocked = Boolean(state.clubRouteUnlocked || currentRoute === 'club');
            club2RouteUnlocked = Boolean(state.club2RouteUnlocked || currentRoute === 'club2');
            gold = state.gold ?? 0;
            inventory = state.inventory ?? [null, null, null];
            dispatchedSword = state.dispatchedSword ?? null;
            dispatchElapsedMs = 0;
            unlockedLevels = new Set(state.unlockedLevels ?? [0]);
            if (state.unlockedRouteLevels) {
                unlockedRouteLevels = {
                    basic: new Set(state.unlockedRouteLevels.basic ?? []),
                    dongryul: new Set(state.unlockedRouteLevels.dongryul ?? []),
                    anime: new Set(state.unlockedRouteLevels.anime ?? []),
                    club: new Set(state.unlockedRouteLevels.club ?? []),
                    club2: new Set(state.unlockedRouteLevels.club2 ?? [])
                };
            } else {
                unlockedRouteLevels = { basic: new Set(), dongryul: new Set(), anime: new Set(), club: new Set(), club2: new Set() };
            }
            items = { success: 3, fail: 3, protect: 3, downgrade: 3, ...(state.items ?? {}) };
            sacrificedLevel = state.sacrificedLevel ?? 0;
            totalCorrectAnswers = state.totalCorrectAnswers ?? 0;
            recentQuestions = state.recentQuestions ?? [];
            unlockedTiers = new Set(state.unlockedTiers ?? []);
            solvedRequiredQs = new Set(state.solvedRequiredQs ?? []);
            if (state.activeBuffs) {
                activeBuffs = {
                    success: Number(state.activeBuffs.success) || 0,
                    fail_reduce: Number(state.activeBuffs.fail_reduce) || 0
                };
            }
            quizStreak = Number(state.quizStreak) || 0;
            quizTotalAnswered = Number(state.quizTotalAnswered) || 0;
            quizTotalCorrect = Number(state.quizTotalCorrect) || 0;
            maintainStreak = Number(state.maintainStreak) || 0;
            failStreak = Number(state.failStreak) || 0;
            freeEnhanceCount = Number(state.freeEnhanceCount) || 0;
            wrongQuizList = Array.isArray(state.wrongQuizList) ? state.wrongQuizList : [];
            updateWrongNoteUI();
            if (state.playerStats && typeof state.playerStats === 'object') {
                playerStats = { ...playerStats, ...state.playerStats };
            }
            playerStats.rescueHelperCount = Number(playerStats.rescueHelperCount) || 0;
            playerStats.rescueQuizCount = Number(playerStats.rescueQuizCount) || 0;
            playerStats.rescueCoinCount = Number(playerStats.rescueCoinCount) || 0;
            playerStats.rescueCount = Number(playerStats.rescueCount) || (playerStats.rescueHelperCount + playerStats.rescueQuizCount + playerStats.rescueCoinCount);
            playerStats.totalGoldEarned = state.totalGoldEarned ?? playerStats.totalGoldEarned ?? 0;
            syncItemAvailability(true);
            updateGoldUI();
            updateItemUI();
            updateProbUI();
            updateInventoryUI();
            updateMultiplierUI();
            updateSwordShopUI();
            updateTierLockUI();
            if (typeof updateDispatchUI === 'function') updateDispatchUI();
        };

        window.showSaveIndicator = function() {
            const ind = document.getElementById('save-indicator');
            ind.style.opacity = '1';
            setTimeout(() => ind.style.opacity = '0', 1800);
        };

        /** --- QUIZ SYSTEM --- */
        let currentQuiz = null;
        let quizAttempts = 0;
        let recentQuestions = [];

        function getAllRequiredQuestions() {
            const list = [];
            const seen = new Set();
            if (!window.quizData || !window.quizData.required) return list;
            const req = window.quizData.required;

            const pushQ = (q) => {
                if (q && q.q && !seen.has(q.q)) {
                    seen.add(q.q);
                    list.push({ ...q, difficulty: q.c1 ? 'medium' : 'easy' });
                }
            };

            if (Array.isArray(req)) {
                req.forEach(pushQ);
            } else if (typeof req === 'object') {
                Object.keys(req).forEach(k => {
                    const val = req[k];
                    if (Array.isArray(val)) val.forEach(pushQ);
                    else pushQ(val);
                });
            }
            return list;
        }

        function getGateDifficulty(cap) {
            if (cap === 5 || cap === 10) return { key: 'easy', label: '난이도 하' };
            if (cap === 15 || cap === 20) return { key: 'medium', label: '난이도 중' };
            return { key: 'hard', label: '난이도 상' };
        }

        function getLockedGate(level) {
            const gate = TIER_GATES.find(g => level === g.cap && !unlockedTiers.has(g.unlockLevel)) || null;
            if (gate && gate.cap === 0) {
                const allReq = getAllRequiredQuestions();
                if (allReq.length === 0) {
                    // 퀴즈 파일에 필수 문제가 없으면 0단계 자동 해금
                    return null;
                }
                const remaining = allReq.filter(q => !solvedRequiredQs.has(q.q));
                if (remaining.length === 0) {
                    unlockedTiers.add(0);
                    return null;
                }
            }
            return gate;
        }

        function isInitialRequiredLocked() {
            return getLockedGate(0) !== null;
        }

        function getRequiredUnits() {
            if (!window.quizData || !Array.isArray(window.quizData.requiredByUnit)) return [];
            return window.quizData.requiredByUnit.filter(u => u && Array.isArray(u.questions) && u.questions.length > 0);
        }

        function getRequiredQuestionsForUnit(unitName) {
            if (!unitName) return getAllRequiredQuestions();
            const units = getRequiredUnits();
            const found = units.find(u => u.unitName === unitName);
            return found ? found.questions : getAllRequiredQuestions();
        }

        function syncRequiredLockButtons() {
            const locked = isInitialRequiredLocked();
            const mainButtons = document.querySelectorAll('#main-area button');
            mainButtons.forEach(btn => {
                if (btn.closest('#tier-lock-overlay') || btn.id === 'btn-toggle-log') return;
                if (locked) {
                    btn.disabled = true;
                    btn.classList.add('req-locked-btn');
                } else {
                    btn.classList.remove('req-locked-btn');
                    btn.disabled = false;
                }
            });

            document.querySelectorAll('#inventory-panel .inv-slot').forEach(slot => {
                slot.style.pointerEvents = locked ? 'none' : '';
                slot.style.opacity = locked ? '0.5' : '';
            });

            if (!locked) {
                if (typeof updateMultiplierUI === 'function') updateMultiplierUI();
                if (typeof updateSwordShopUI === 'function') updateSwordShopUI();
            }
        }

        function updateTierLockUI() {
            const overlay = document.getElementById('tier-lock-overlay');
            const titleEl = document.getElementById('tier-lock-title');
            const msgEl = document.getElementById('tier-lock-msg');
            const btnGroup = document.getElementById('tier-lock-btn-group');
            const gate = getLockedGate(currentLevel);

            syncRequiredLockButtons();

            if (gate) {
                if (gate.cap === 0) {
                    const loadedUnitCount = (window.quizData && Array.isArray(window.quizData.requiredByUnit)) ? window.quizData.requiredByUnit.length : 1;
                    const reqUnits = getRequiredUnits();
                    titleEl.innerText = '강화 화면 잠금';
                    msgEl.innerHTML = `<span style="display:block; color:#e74c3c; font-size:0.95rem; line-height:1.45;">※ 필수 문제는 틀리면 1번 문제부터 처음부터 다시 풀어야 합니다. 모두 맞히면 500G를 획득합니다!</span>`;

                    btnGroup.innerHTML = '';
                    if (loadedUnitCount >= 2 && reqUnits.length >= 1) {
                        reqUnits.forEach(u => {
                            const solvedInUnit = u.questions.filter(q => solvedRequiredQs.has(q.q)).length;
                            const isDone = solvedInUnit >= u.questions.length;
                            const b = document.createElement('button');
                            b.style.cssText = isDone
                                ? 'background:#27ae60; color:#fff; border:3px solid #1e8449; font-size:1.15rem; padding:8px 14px; font-weight:bold; box-shadow:2px 2px 0 #1e8449; width:100%; line-height:1.25; cursor:default; opacity:0.9;'
                                : 'background:#3498db; color:#fff; border:3px solid #2980b9; font-size:1.15rem; padding:8px 14px; font-weight:bold; box-shadow:3px 3px 0 #1f618d; width:100%; line-height:1.25;';
                            b.disabled = isDone;
                            const titleLine = isDone ? '✅ 필수 문제 완료' : '📝 필수 문제 풀기';
                            b.innerHTML = `${titleLine}<br><span style="font-size:0.82rem; font-weight:normal; opacity:0.95;">(${u.unitName} · ${solvedInUnit}/${u.questions.length})</span>`;
                            if (!isDone) {
                                b.onclick = () => openRequiredQuiz(u.unitName);
                            }
                            btnGroup.appendChild(b);
                        });
                    } else {
                        const b = document.createElement('button');
                        b.id = 'btn-required-quiz';
                        b.style.cssText = 'background: #3498db; color: #fff; border: 3px solid #2980b9; font-size: 1.35rem; padding: 11px 24px; font-weight: bold; box-shadow: 3px 3px 0 #1f618d; width: 100%;';
                        b.innerText = '📝 필수 문제 풀기';
                        b.onclick = () => openRequiredQuiz();
                        btnGroup.appendChild(b);
                    }
                } else {
                    const diff = getGateDifficulty(gate.cap);
                    titleEl.innerText = '다음 강화 구간 잠금';
                    msgEl.innerHTML = `${gate.cap}단계에서 다음 단계로<br>강화하기 위해서는<br><strong>${diff.label}</strong> 문제를 풀어야 넘어갈 수 있습니다!`;
                    btnGroup.innerHTML = '';
                    const b = document.createElement('button');
                    b.id = 'btn-required-quiz';
                    b.style.cssText = 'background: #3498db; color: #fff; border: 3px solid #2980b9; font-size: 1.35rem; padding: 11px 24px; font-weight: bold; box-shadow: 3px 3px 0 #1f618d; width: 100%;';
                    b.innerText = `📝 구간 해금 문제 (${diff.label})`;
                    b.onclick = () => openRequiredQuiz();
                    btnGroup.appendChild(b);
                }
                overlay.style.display = 'flex';
                btnEnhance.disabled = true;
            } else {
                overlay.style.display = 'none';
                if (!isAnimating) {
                    btnEnhance.disabled = false;
                }
            }
        }

        function updateStreakGaugeUI(show = false) {
            const wrap = document.getElementById('quiz-streak-gauge-wrap');
            if (!wrap) return;
            if (isRequiredQuiz || isRescueQuiz || !show) {
                wrap.style.display = 'none';
                return;
            }
            wrap.style.display = 'block';
            const cycleNum = quizStreak > 0 ? Math.floor((quizStreak - 1) / 15) + 1 : 1;
            const cycleBase = (cycleNum - 1) * 15;
            const filled = quizStreak > 0 ? ((quizStreak - 1) % 15) + 1 : 0;
            const countEl = document.getElementById('streak-gauge-count');
            const stepEl = document.getElementById('streak-gauge-step');
            if (countEl) countEl.innerText = `🔥 연속 정답: ${quizStreak}`;
            if (stepEl) stepEl.innerText = cycleNum > 1 ? `${cycleNum}회차 · ${filled} / 15칸` : `${filled} / 15칸`;

            const cellsEl = document.getElementById('streak-gauge-cells');
            if (cellsEl) {
                let cellsHtml = '';
                for (let i = 1; i <= 15; i++) {
                    const tier = i <= 5 ? 'tier-1' : (i <= 10 ? 'tier-2' : 'tier-3');
                    const isMilestone = (i === 5 || i === 10 || i === 15) ? ' milestone' : '';
                    const isFilled = i <= filled ? ' filled' : '';
                    cellsHtml += `<div class="streak-cell ${tier}${isMilestone}${isFilled}" title="${cycleBase + i}연속"></div>`;
                }
                cellsEl.innerHTML = cellsHtml;
            }

            const ms5 = document.getElementById('ms-tag-5');
            const ms10 = document.getElementById('ms-tag-10');
            const ms15 = document.getElementById('ms-tag-15');
            if (ms5) {
                ms5.innerText = `${cycleBase + 5}연속: 💰 +500G`;
                ms5.className = 'streak-milestone-tag' + (filled >= 5 ? ' reached-1' : '');
            }
            if (ms10) {
                ms10.innerText = `${cycleBase + 10}연속: 🛡️ 실패 -10% (+3회)`;
                ms10.className = 'streak-milestone-tag' + (filled >= 10 ? ' reached-2' : '');
            }
            if (ms15) {
                ms15.innerText = `${cycleBase + 15}연속: ⭐ 성공 +10% (+3회)`;
                ms15.className = 'streak-milestone-tag' + (filled >= 15 ? ' reached-3' : '');
            }
        }

        function stopRescueQuizTimer() {
            if (rescueQuizTimerId !== null) {
                clearInterval(rescueQuizTimerId);
                rescueQuizTimerId = null;
            }
            const timerWrap = document.getElementById('rescue-timer-wrap');
            if (timerWrap) {
                timerWrap.style.display = 'none';
                timerWrap.classList.remove('urgent');
            }
        }

        function startRescueQuizTimer() {
            stopRescueQuizTimer();
            const timerWrap = document.getElementById('rescue-timer-wrap');
            const timerText = document.getElementById('rescue-timer-text');
            const timerBar = document.getElementById('rescue-timer-bar');
            rescueQuizEndTime = Date.now() + RESCUE_QUIZ_DURATION_MS;
            if (timerWrap) timerWrap.style.display = 'block';

            const updateTick = () => {
                if (!isRescueQuiz || rescueQuizResolved) {
                    stopRescueQuizTimer();
                    return;
                }
                const remaining = Math.max(0, rescueQuizEndTime - Date.now());
                const sec = (remaining / 1000).toFixed(1);
                const pct = (remaining / RESCUE_QUIZ_DURATION_MS) * 100;
                if (timerText) timerText.innerText = `🚨 긴급 과학 퀴즈! 남은 시간: ${sec}초`;
                if (timerBar) timerBar.style.width = `${pct.toFixed(1)}%`;
                if (timerWrap) {
                    timerWrap.classList.toggle('urgent', remaining <= 10000);
                }
                if (remaining <= 0) {
                    stopRescueQuizTimer();
                    finalizeRescueQuiz(false, '시간 초과');
                }
            };
            updateTick();
            rescueQuizTimerId = setInterval(updateTick, 80);
        }

        function lockRescueQuizInputs() {
            document.querySelectorAll('#quiz-choices button').forEach(btn => {
                btn.disabled = true;
            });
            const ansInput = document.getElementById('quiz-answer-input');
            if (ansInput) ansInput.disabled = true;
            const submitBtn = document.querySelector('#quiz-input-area button');
            if (submitBtn) submitBtn.disabled = true;
        }

        function unlockQuizInputs() {
            const ansInput = document.getElementById('quiz-answer-input');
            if (ansInput) ansInput.disabled = false;
            const submitBtn = document.querySelector('#quiz-input-area button');
            if (submitBtn) submitBtn.disabled = false;
        }

        function openRescueQuiz() {
            isRequiredQuiz = false;
            isRescueQuiz = true;
            rescueQuizResolved = false;
            rescueQuizSubmitted = false;
            pendingUnlockTier = null;
            pendingRequiredUnit = null;

            const titleEl = document.getElementById('quiz-title');
            titleEl.innerText = '🚨 긴급 과학 퀴즈! (파괴 방어)';
            titleEl.style.borderColor = '#c0392b';
            titleEl.style.color = '#c0392b';

            const infoMsg = document.getElementById('quiz-info-msg');
            infoMsg.innerText = `※ 30초 내에 1문제를 맞히면 Lv.${currentLevel} ${getSwordName(currentLevel, currentRoute)}의 파괴를 막아냅니다! (기회 1회 · 오답/시간초과 시 파괴)`;
            infoMsg.style.display = 'block';

            document.getElementById('quiz-streak').style.display = 'none';
            const abandonBtn = document.querySelector('#quiz-abandon-btn button');
            if (abandonBtn) abandonBtn.innerText = '포기하기 (검이 즉시 파괴됩니다)';

            updateStreakGaugeUI();
            document.getElementById('quiz-modal').style.display = 'flex';
            startRandomQuiz();
            if (currentQuiz) {
                startRescueQuizTimer();
            } else {
                finalizeRescueQuiz(false, '문제 없음');
            }
        }

        function finalizeRescueQuiz(saved, reasonText = '') {
            if (rescueQuizResolved) return;
            rescueQuizResolved = true;
            stopRescueQuizTimer();

            playerStats.enhanceCount++;
            maintainStreak = 0;

            rescueShards = [];
            rescueCracks = [];
            rescueSparkles = [];

            if (saved) {
                playerStats.maintainCount++;
                playerStats.rescueQuizCount = (playerStats.rescueQuizCount || 0) + 1;
                playerStats.rescueCount = (playerStats.rescueHelperCount || 0) + playerStats.rescueQuizCount + (playerStats.rescueCoinCount || 0);
                hitEffectResult = 'RESCUE_SUCCESS';
                hammerState = 'HIT';
                hitEffectTime = 500;
                wasSuspense = false;
                playSfx('RESCUE');
                addLog(`🛡️ [긴급 복구 성공!] 30초 퀴즈를 맞혀 Lv.${currentLevel} ${getSwordName(currentLevel, currentRoute)}을(를) 지켜냈습니다!`, 'c-s');
            } else {
                document.getElementById('quiz-modal').style.display = 'none';
                currentQuiz = null;
                isRescueQuiz = false;
                const titleEl = document.getElementById('quiz-title');
                if (titleEl) { titleEl.style.borderColor = '#333'; titleEl.style.color = ''; }

                const lostLvl = currentLevel;
                const lostName = getSwordName(currentLevel, currentRoute);
                currentLevel = 0;
                currentRoute = 'basic';
                hitEffectResult = 'DESTROY';
                hammerState = 'HIT';
                hitEffectTime = 500;
                wasSuspense = false;
                playSfx('DESTROY');
                addLog(`💥 [긴급 복구 실패 (${reasonText})] Lv.${lostLvl} ${lostName}이(가) 산산조각 났습니다...`, 'c-d');
                const rewarded = recordDestroyAndCheckReward();
                const rewardLine = rewarded ? `

🎁 누적 파괴 ${playerStats.destroyCount}회 달성!
장비 파괴 보호권 1개가 지급되었습니다!` : '';
                document.getElementById('custom-alert-message').innerText = `💥 긴급 과학 퀴즈 실패 (${reasonText})!
Lv.${lostLvl} ${lostName}이(가) 결국 파괴되었습니다...${rewardLine}`;
                document.getElementById('custom-alert-modal').style.display = 'flex';
            }

            syncItemAvailability();
            updateProbUI();
            updateTierLockUI();
            updateSwordShopUI();
            if (typeof updateDevPanelUI === 'function') updateDevPanelUI();
            triggerAutoSave();
        }

        function openRescueHelperModal(helper, quote, savedLevel, savedRoute) {
            const modal = document.getElementById('rescue-helper-modal');
            const content = document.getElementById('rescue-helper-content');
            const badge = document.getElementById('rescue-helper-badge');
            const icon = document.getElementById('rescue-helper-icon');
            const title = document.getElementById('rescue-helper-title');
            const quoteEl = document.getElementById('rescue-helper-quote');
            const statusEl = document.getElementById('rescue-helper-status');
            if (!modal || !content) return;

            content.className = savedRoute === 'dongryul' ? 'route-dongryul' : (savedRoute === 'anime' ? 'route-anime' : (savedRoute === 'club' ? 'route-club' : (savedRoute === 'club2' ? 'route-club2' : 'route-basic')));
            if (badge) { badge.innerText = helper.badge; badge.style.background = helper.badgeBg; }
            if (icon) icon.innerText = helper.icon;
            if (title) title.innerText = helper.title;
            if (quoteEl) quoteEl.innerText = `"${quote}"`;
            if (statusEl) statusEl.innerText = `🛡️ 파괴 무효화! Lv.${savedLevel} ${getSwordName(savedLevel, savedRoute)} 유지!`;
            modal.style.display = 'flex';
        }

        function closeRescueHelperModal() {
            const modal = document.getElementById('rescue-helper-modal');
            if (modal) modal.style.display = 'none';
        }

        function openRescueCoinModal() {
            if (rescueCoinTimeoutId) {
                clearTimeout(rescueCoinTimeoutId);
                rescueCoinTimeoutId = null;
            }
            rescueCoinState = 'READY';
            rescueCoinOutcomeSaved = null;

            const modal = document.getElementById('rescue-coin-modal');
            const content = document.getElementById('rescue-coin-content');
            const titleEl = document.getElementById('rescue-coin-title');
            const descEl = document.getElementById('rescue-coin-desc');
            const wrapper = document.getElementById('coin-wrapper');
            const coin3d = document.getElementById('coin-3d');
            const shadow = document.getElementById('coin-shadow');
            const resultEl = document.getElementById('rescue-coin-result');
            const tossBtn = document.getElementById('btn-coin-toss');
            const confirmBtn = document.getElementById('btn-coin-confirm');
            if (!modal) return;

            if (content) content.className = '';
            if (titleEl) titleEl.innerText = '파괴 직전! 운명에 맡겨라!';
            if (descEl) descEl.innerHTML = `<strong>Lv.${currentLevel} ${getSwordName(currentLevel, currentRoute)}</strong>이(가) 파괴 위기입니다!<br>앞면(🛡️ 파괴 방지) 50% · 뒷면(💥 파괴) 50%`;

            if (wrapper) {
                wrapper.classList.remove('coin-tossing', 'coin-idle');
                void wrapper.offsetWidth;
                wrapper.classList.add('coin-idle');
            }
            if (coin3d) {
                coin3d.classList.remove('spin-heads', 'spin-tails');
                coin3d.style.transform = '';
            }
            if (shadow) {
                shadow.classList.remove('shadow-tossing');
            }
            if (resultEl) {
                resultEl.style.display = 'none';
                resultEl.className = '';
                resultEl.innerHTML = '';
            }
            if (tossBtn) {
                tossBtn.style.display = 'block';
                tossBtn.disabled = false;
                tossBtn.innerText = '🪙 동전 던지기';
            }
            if (confirmBtn) {
                confirmBtn.style.display = 'none';
            }
            modal.style.display = 'flex';
        }

        function tossRescueCoin() {
            if (rescueCoinState !== 'READY') return;
            rescueCoinState = 'TOSSING';

            const isHeads = Math.random() < 0.5;
            rescueCoinOutcomeSaved = isHeads;

            const wrapper = document.getElementById('coin-wrapper');
            const coin3d = document.getElementById('coin-3d');
            const shadow = document.getElementById('coin-shadow');
            const tossBtn = document.getElementById('btn-coin-toss');
            const titleEl = document.getElementById('rescue-coin-title');

            playSfx('COIN_TOSS');
            if (titleEl) titleEl.innerText = '🪙 동전이 하늘 위로 날아오릅니다...!';
            if (tossBtn) {
                tossBtn.disabled = true;
                tossBtn.innerText = '하늘로 던지는 중...';
            }

            if (wrapper) {
                wrapper.classList.remove('coin-idle', 'coin-tossing');
                void wrapper.offsetWidth;
                wrapper.classList.add('coin-tossing');
            }
            if (coin3d) {
                coin3d.classList.remove('spin-heads', 'spin-tails');
                void coin3d.offsetWidth;
                coin3d.classList.add(isHeads ? 'spin-heads' : 'spin-tails');
            }
            if (shadow) {
                shadow.classList.remove('shadow-tossing');
                void shadow.offsetWidth;
                shadow.classList.add('shadow-tossing');
            }

            rescueCoinTimeoutId = setTimeout(() => {
                rescueCoinTimeoutId = null;
                finalizeRescueCoinResult(isHeads);
            }, 1780);
        }

        function finalizeRescueCoinResult(isHeads) {
            if (rescueCoinState !== 'TOSSING') return;
            rescueCoinState = 'DONE';

            const content = document.getElementById('rescue-coin-content');
            const titleEl = document.getElementById('rescue-coin-title');
            const resultEl = document.getElementById('rescue-coin-result');
            const tossBtn = document.getElementById('btn-coin-toss');
            const confirmBtn = document.getElementById('btn-coin-confirm');

            playerStats.enhanceCount++;
            maintainStreak = 0;

            rescueShards = [];
            rescueCracks = [];
            rescueSparkles = [];

            if (tossBtn) tossBtn.style.display = 'none';

            if (isHeads) {
                playerStats.maintainCount++;
                playerStats.rescueCoinCount = (playerStats.rescueCoinCount || 0) + 1;
                playerStats.rescueCount = (playerStats.rescueHelperCount || 0) + (playerStats.rescueQuizCount || 0) + playerStats.rescueCoinCount;
                playSfx('RESCUE');
                if (content) content.className = 'coin-result-heads';
                if (titleEl) titleEl.innerText = '🎉 앞면! 파괴 방지 성공!';
                if (resultEl) {
                    resultEl.className = 'res-heads';
                    resultEl.innerHTML = `🛡️ 앞면이 나왔습니다!<br><strong>Lv.${currentLevel} ${getSwordName(currentLevel, currentRoute)}</strong>이(가) 파괴를 면했습니다!`;
                    resultEl.style.display = 'block';
                }
                if (confirmBtn) {
                    confirmBtn.style.display = 'block';
                    confirmBtn.style.background = '#27ae60';
                    confirmBtn.style.color = '#fff';
                    confirmBtn.innerText = '🛡️ 검 지키고 돌아가기';
                }
                addLog(`🪙 [동전 뒤집기 · 앞면!] 파괴 방지 성공! Lv.${currentLevel} ${getSwordName(currentLevel, currentRoute)} 유지!`, 'c-s');
            } else {
                const lostLvl = currentLevel;
                const lostName = getSwordName(currentLevel, currentRoute);
                currentLevel = 0;
                currentRoute = 'basic';
                playSfx('DESTROY');
                const rewarded = recordDestroyAndCheckReward();
                const rewardHtml = rewarded
                    ? `<br><span style="color:#1e8449; display:inline-block; margin-top:6px;">🎁 누적 파괴 ${playerStats.destroyCount}회 보상! 장비 파괴 보호권 +1 지급!</span>`
                    : '';
                if (content) content.className = 'coin-result-tails';
                if (titleEl) titleEl.innerText = '💥 뒷면... 검이 파괴되었습니다...';
                if (resultEl) {
                    resultEl.className = 'res-tails';
                    resultEl.innerHTML = `💥 뒷면이 나왔습니다...<br><strong>Lv.${lostLvl} ${lostName}</strong>이(가) 산산조각 났습니다.${rewardHtml}`;
                    resultEl.style.display = 'block';
                }
                if (confirmBtn) {
                    confirmBtn.style.display = 'block';
                    confirmBtn.style.background = '#e74c3c';
                    confirmBtn.style.color = '#fff';
                    confirmBtn.innerText = '확인하고 돌아가기';
                }
                addLog(`🪙 [동전 뒤집기 · 뒷면...] Lv.${lostLvl} ${lostName}이(가) 파괴되었습니다...`, 'c-d');
            }

            syncItemAvailability();
            updateProbUI();
            updateTierLockUI();
            updateSwordShopUI();
            if (typeof updateDevPanelUI === 'function') updateDevPanelUI();
            triggerAutoSave();
        }

        function closeRescueCoinModal(forceReset = false) {
            if (rescueCoinTimeoutId) {
                clearTimeout(rescueCoinTimeoutId);
                rescueCoinTimeoutId = null;
            }
            const modal = document.getElementById('rescue-coin-modal');
            if (modal) modal.style.display = 'none';

            if (!forceReset && rescueCoinState === 'DONE') {
                hitEffectResult = rescueCoinOutcomeSaved ? 'RESCUE_SUCCESS' : 'DESTROY';
                hammerState = 'HIT';
                hitEffectTime = 450;
                wasSuspense = false;
            }
            rescueCoinState = 'IDLE';
            rescueCoinOutcomeSaved = null;
        }

        function getQuizAccuracyInfo() {
            const total = quizTotalAnswered;
            const correct = quizTotalCorrect;
            const rate = total > 0 ? Math.round((correct / total) * 1000) / 10 : 100;
            const isApplied = total >= QUIZ_ACCURACY_MIN_QUESTIONS;
            if (!isApplied) {
                return { total, correct, rate, isApplied: false, mult: 1.0, tier: '기본', color: '#7f8c8d' };
            }
            if (rate >= 90) return { total, correct, rate, isApplied: true, mult: 1.2, tier: '우수', color: '#27ae60' };
            if (rate >= 70) return { total, correct, rate, isApplied: true, mult: 1.0, tier: '보통', color: '#2980b9' };
            if (rate >= 50) return { total, correct, rate, isApplied: true, mult: 0.7, tier: '주의', color: '#e67e22' };
            return { total, correct, rate, isApplied: true, mult: 0.3, tier: '찍기 주의', color: '#c0392b' };
        }

        function updateQuizAccuracyUI() {
            const bar = document.getElementById('quiz-accuracy-bar');
            if (!bar) return;
            const info = getQuizAccuracyInfo();
            if (isRequiredQuiz || isRescueQuiz || !info.isApplied) {
                bar.style.display = 'none';
                return;
            }
            bar.style.display = 'block';
            bar.style.borderColor = info.color;
            bar.innerHTML = `📊 정답률: <span style="color:${info.color};">${info.rate.toFixed(1)}%</span> (${info.correct}/${info.total}) · 보상 배율 <span style="color:${info.color};">x${info.mult.toFixed(1)} (${info.tier})</span>`;
        }

        function clearWrongRevealTimer() {
            if (wrongRevealTimerId !== null) {
                clearInterval(wrongRevealTimerId);
                wrongRevealTimerId = null;
            }
        }

        function getCorrectAnswerDisplay(quizObj) {
            if (!quizObj) return '';
            const ansKey = String(quizObj.a ?? '').trim();
            const choiceVal = quizObj['c' + ansKey];
            if (choiceVal !== undefined && choiceVal !== null && String(choiceVal).trim() !== '') {
                return String(choiceVal);
            }
            return ansKey;
        }

        function updateWrongNoteUI() {
            const btn = document.getElementById('btn-review-wrong');
            const cntEl = document.getElementById('wrong-note-count');
            if (!btn || !cntEl) return;
            const count = wrongQuizList.length;
            cntEl.innerText = count;
            btn.disabled = (count === 0);
            btn.title = count > 0 ? `틀린 문제 ${count}개를 다시 풀어보세요!` : '오답 노트에 저장된 문제가 없습니다.';
        }

        function recordWrongQuiz(qObj) {
            if (!qObj || !qObj.q) return;
            if (wrongQuizList.some(item => item.q === qObj.q)) return;
            wrongQuizList.push({ ...qObj });
            if (wrongQuizList.length > 30) wrongQuizList.shift();
            updateWrongNoteUI();
        }

        function openReviewQuiz() {
            if (isInitialRequiredLocked()) return;
            if (wrongQuizList.length === 0) {
                alert('복습할 오답 문제가 없습니다!');
                return;
            }
            stopRescueQuizTimer();
            isRequiredQuiz = false;
            isRescueQuiz = false;
            isReviewQuiz = true;
            pendingUnlockTier = null;
            const titleEl = document.getElementById('quiz-title');
            titleEl.innerText = '📓 오답 노트 복습';
            titleEl.style.borderColor = '#ea580c';
            titleEl.style.color = '#ea580c';
            const abandonBtn = document.querySelector('#quiz-abandon-btn button');
            if (abandonBtn) abandonBtn.innerText = '복습 그만하기';
            document.getElementById('quiz-info-msg').style.display = 'none';
            document.getElementById('quiz-streak').style.display = 'none';
            updateStreakGaugeUI(false);
            document.getElementById('quiz-modal').style.display = 'flex';
            startRandomQuiz();
        }

        function claimReviewReward(choice) {
            if (!reviewRewardPending) return;
            reviewRewardPending = false;
            let rewardLabel = '';
            if (choice === 'gold') {
                addGold(400);
                updateGoldUI();
                rewardLabel = '💰 400G';
                addLog('📓 [오답 복습 보상] 💰 400G를 선택해 획득했습니다!', 'c-s');
            } else {
                items.success = (Number(items.success) || 0) + 1;
                updateItemUI();
                rewardLabel = '⚡ 성공 확률 증가 물약 1개';
                addLog('📓 [오답 복습 보상] ⚡ 성공 확률 증가 물약 1개를 선택해 획득했습니다!', 'c-s');
            }
            const remainCount = wrongQuizList.length;
            const resultMsg = document.getElementById('quiz-result-message');
            const successActions = document.getElementById('quiz-success-actions');
            if (resultMsg) {
                resultMsg.innerHTML = remainCount > 0
                    ? `보상 획득 완료: <strong>${rewardLabel}</strong><br>(남은 오답: <strong>${remainCount}개</strong>)`
                    : `보상 획득 완료: <strong>${rewardLabel}</strong><br>🎉 모든 오답 노트를 완료했습니다!`;
            }
            if (successActions) {
                successActions.innerHTML = remainCount > 0
                    ? `
                        <button class="quiz-btn" onclick="startRandomQuiz()" style="background:#27ae60; color:white; margin:0; flex:1;">다음 오답 풀기 (${remainCount})</button>
                        <button class="quiz-btn" onclick="closeQuiz()" style="background:#e74c3c; color:white; margin:0; flex:1;">그만 풀기</button>
                    `
                    : `<button class="quiz-btn" onclick="closeQuiz()" style="background:#27ae60; color:white; margin:0; flex:1;">오답 복습 완료 (닫기)</button>`;
            }
            triggerAutoSave();
        }

        function openQuiz() {
            if (isInitialRequiredLocked()) return;
            stopRescueQuizTimer();
            isRequiredQuiz = false;
            isRescueQuiz = false;
            isReviewQuiz = false;
            pendingUnlockTier = null;
            const titleEl = document.getElementById('quiz-title');
            titleEl.innerText = '퀴즈로 돈벌기';
            titleEl.style.borderColor = '#333';
            titleEl.style.color = '';
            const abandonBtn = document.querySelector('#quiz-abandon-btn button');
            if (abandonBtn) abandonBtn.innerText = '포기하기 (연속 정답 초기화)';
            document.getElementById('quiz-info-msg').style.display = 'none';
            document.getElementById('quiz-streak').style.display = 'none';
            updateStreakGaugeUI();
            document.getElementById('quiz-modal').style.display = 'flex';
            startRandomQuiz();
        }

        function openRequiredQuiz(unitName = null) {
            const gate = getLockedGate(currentLevel);
            if (!gate) {
                updateTierLockUI();
                return;
            }
            stopRescueQuizTimer();
            isRequiredQuiz = true;
            isRescueQuiz = false;
            pendingUnlockTier = gate;
            pendingRequiredUnit = unitName;
            const titleEl = document.getElementById('quiz-title');
            titleEl.style.borderColor = '#333';
            titleEl.style.color = '';
            const abandonBtn = document.querySelector('#quiz-abandon-btn button');
            if (abandonBtn) abandonBtn.innerText = '포기하기 (닫기)';
            const infoMsg = document.getElementById('quiz-info-msg');
            if (gate.cap === 0) {
                const targetReq = getRequiredQuestionsForUnit(pendingRequiredUnit);
                const solvedCount = targetReq.filter(q => solvedRequiredQs.has(q.q)).length;
                const unitLabel = pendingRequiredUnit ? `[${pendingRequiredUnit}] ` : '';
                titleEl.innerText = `🔒 ${unitLabel}필수 문제 (${solvedCount + 1}/${targetReq.length})`;
                infoMsg.style.display = 'none';
            } else {
                const diff = getGateDifficulty(gate.cap);
                titleEl.innerText = `🔒 ${gate.cap}단계 해금 (${diff.label})`;
                infoMsg.innerText = '※ 구간 해금 문제는 단 한 번의 기회만 주어지며, 틀리면 강화 단계가 1단계 하락합니다.';
                infoMsg.style.display = 'block';
            }
            document.getElementById('quiz-streak').style.display = 'none';
            updateStreakGaugeUI();
            document.getElementById('quiz-modal').style.display = 'flex';
            startRandomQuiz();
        }

        function closeQuiz() {
            stopRescueQuizTimer();
            clearWrongRevealTimer();
            const wasUnresolvedRescue = isRescueQuiz && !rescueQuizResolved;
            document.getElementById('quiz-modal').style.display = 'none';
            currentQuiz = null;
            const titleEl = document.getElementById('quiz-title');
            if (titleEl) { titleEl.style.borderColor = '#333'; titleEl.style.color = ''; }

            if (!isRequiredQuiz && !isRescueQuiz) {
                quizStreak = 0;
            }
            isRequiredQuiz = false;
            isRescueQuiz = false;
            isReviewQuiz = false;
            reviewRewardPending = false;
            rescueQuizSubmitted = false;
            pendingUnlockTier = null;
            pendingRequiredUnit = null;
            unlockQuizInputs();

            if (wasUnresolvedRescue) {
                finalizeRescueQuiz(false, '포기');
                return;
            }
            updateTierLockUI();
        }

        function startRandomQuiz() {
            if (isReviewQuiz) {
                if (wrongQuizList.length === 0) {
                    closeQuiz();
                    return;
                }
                const picked = wrongQuizList[Math.floor(Math.random() * wrongQuizList.length)];
                currentQuiz = picked;
                quizAttempts = 0;
                clearWrongRevealTimer();
                unlockQuizInputs();
                document.getElementById('quiz-play').style.display = 'block';
                const qEl = document.getElementById('quiz-question');
                qEl.style.display = 'block';
                qEl.innerText = `[오답 복습] ${currentQuiz.q}`;
                document.getElementById('quiz-result-message').innerText = '';
                document.getElementById('quiz-success-actions').style.display = 'none';
                document.getElementById('quiz-abandon-btn').style.display = 'block';
                updateStreakGaugeUI(false);
                if (currentQuiz.c1) {
                    document.getElementById('quiz-input-area').style.display = 'none';
                    const choicesDiv = document.getElementById('quiz-choices');
                    choicesDiv.style.display = 'block';
                    choicesDiv.innerHTML = '';
                    [1, 2, 3, 4].forEach(num => {
                        const text = currentQuiz[`c${num}`];
                        if (text) {
                            const btn = document.createElement('button');
                            btn.innerText = `${num}. ${text}`;
                            btn.onclick = () => submitMultipleChoice(String(num));
                            choicesDiv.appendChild(btn);
                        }
                    });
                } else {
                    document.getElementById('quiz-choices').style.display = 'none';
                    document.getElementById('quiz-input-area').style.display = 'block';
                    const inp = document.getElementById('quiz-answer-input');
                    inp.value = '';
                    inp.focus();
                }
                return;
            }
            let allQs = [];
            let requiredQs = [];
            
            const addQuestions = (dataObj) => {
                if (dataObj.easy) allQs = allQs.concat(dataObj.easy.map(q => ({...q, difficulty: 'easy'})));
                if (dataObj.medium) allQs = allQs.concat(dataObj.medium.map(q => ({...q, difficulty: 'medium'})));
                if (dataObj.hard) allQs = allQs.concat(dataObj.hard.map(q => ({...q, difficulty: 'hard'})));

                if (isRequiredQuiz && pendingUnlockTier && dataObj.required) {
                    const tierKey = pendingUnlockTier.unlockLevel;
                    if (Array.isArray(dataObj.required)) {
                        requiredQs = requiredQs.concat(dataObj.required.map(q => ({...q, difficulty: q.c1 ? 'medium' : 'easy'})));
                    } else if (typeof dataObj.required === 'object' && dataObj.required[tierKey]) {
                        const tierData = dataObj.required[tierKey];
                        if (Array.isArray(tierData)) {
                            requiredQs = requiredQs.concat(tierData.map(q => ({...q, difficulty: q.c1 ? 'medium' : 'easy'})));
                        } else if (typeof tierData === 'object' && tierData.q) {
                            requiredQs.push({...tierData, difficulty: tierData.c1 ? 'medium' : 'easy'});
                        }
                    }
                }
            };

            if (window.quizData && typeof window.quizData === 'object') {
                addQuestions(window.quizData);
            }

            if (isRequiredQuiz && pendingUnlockTier) {
                if (pendingUnlockTier.cap === 0) {
                    const targetReq = getRequiredQuestionsForUnit(pendingRequiredUnit);
                    const unsolvedReq = targetReq.filter(q => !solvedRequiredQs.has(q.q));
                    if (unsolvedReq.length === 0) {
                        const allRemaining = getAllRequiredQuestions().filter(q => !solvedRequiredQs.has(q.q));
                        if (allRemaining.length === 0) unlockedTiers.add(0);
                        closeQuiz();
                        return;
                    }
                    const solvedCount = targetReq.length - unsolvedReq.length;
                    const unitLabel = pendingRequiredUnit ? `[${pendingRequiredUnit}] ` : '';
                    document.getElementById('quiz-title').innerText = `🔒 ${unitLabel}필수 문제 (${solvedCount + 1}/${targetReq.length})`;
                    currentQuiz = unsolvedReq[0];
                    quizAttempts = 0;
                } else {
                    const diff = getGateDifficulty(pendingUnlockTier.cap);
                    let diffPool = allQs.filter(q => q.difficulty === diff.key);
                    if (diffPool.length === 0) diffPool = allQs;
                    if (diffPool.length === 0) {
                        addLog("문제 데이터가 없습니다. 파일을 확인해주세요!", "c-d");
                        closeQuiz();
                        return;
                    }
                    let availableQs = diffPool.filter(q => !recentQuestions.includes(q.q));
                    if (availableQs.length === 0) availableQs = diffPool;
                    const randIdx = Math.floor(Math.random() * availableQs.length);
                    currentQuiz = availableQs[randIdx];
                    quizAttempts = 0;
                    recentQuestions.push(currentQuiz.q);
                    if (recentQuestions.length > 10) recentQuestions.shift();
                }
            } else {
                if (allQs.length === 0) {
                    addLog("문제 데이터가 없습니다. 파일을 확인해주세요!", "c-d");
                    closeQuiz();
                    return;
                }

                const maxReachedLevel = Math.max(0, currentLevel, ...Array.from(unlockedLevels));
                const easyQs = allQs.filter(q => q.difficulty === 'easy');
                const mediumQs = allQs.filter(q => q.difficulty === 'medium');
                const hardQs = allQs.filter(q => q.difficulty === 'hard');

                let targetPool = allQs;
                let allowedFallback = allQs;
                const r = Math.random();

                if (maxReachedLevel <= 10) {
                    targetPool = easyQs;
                    allowedFallback = easyQs;
                } else if (maxReachedLevel <= 20) {
                    allowedFallback = [...easyQs, ...mediumQs];
                    if (r < 0.7 && mediumQs.length > 0) targetPool = mediumQs;
                    else if (easyQs.length > 0) targetPool = easyQs;
                    else targetPool = allowedFallback;
                } else {
                    allowedFallback = allQs;
                    if (r < 0.6 && hardQs.length > 0) targetPool = hardQs;
                    else if (r < 0.85 && mediumQs.length > 0) targetPool = mediumQs;
                    else if (easyQs.length > 0) targetPool = easyQs;
                    else targetPool = allQs;
                }

                if (targetPool.length === 0) {
                    targetPool = allowedFallback.length > 0 ? allowedFallback : allQs;
                }

                let availableQs = targetPool.filter(q => !recentQuestions.includes(q.q));
                if (availableQs.length === 0) availableQs = allowedFallback.filter(q => !recentQuestions.includes(q.q));
                if (availableQs.length === 0) availableQs = targetPool;

                const randIdx = Math.floor(Math.random() * availableQs.length);
                currentQuiz = availableQs[randIdx];
                quizAttempts = 0;
                
                recentQuestions.push(currentQuiz.q);
                if (recentQuestions.length > 10) recentQuestions.shift();
            }

            const quizPlayEl = document.getElementById('quiz-play');
            quizPlayEl.style.display = 'block';
            quizPlayEl.scrollTop = 0;
            document.getElementById('quiz-question').style.display = 'block'; 
            document.getElementById('quiz-question').innerHTML = `Q. ${currentQuiz.q}`;
            clearWrongRevealTimer();
            document.getElementById('quiz-streak').innerText = `🔥 연속 정답: ${quizStreak}`;
            updateStreakGaugeUI();
            updateQuizAccuracyUI();
            if (!isRequiredQuiz && !isRescueQuiz) {
                document.getElementById('quiz-info-msg').style.display = 'none';
                document.getElementById('quiz-streak').style.display = 'none';
            }
            document.getElementById('quiz-result-message').innerText = '';
            document.getElementById('quiz-success-actions').style.display = 'none';
            document.getElementById('quiz-abandon-btn').style.display = 'block';

            unlockQuizInputs();
            const inputArea = document.getElementById('quiz-input-area');
            const choicesArea = document.getElementById('quiz-choices');

            // c1, c2, c3, ... 개수 제한 없이 동적으로 모든 보기 수집 (2개, 4개, 6개 이상 모두 지원)
            const choiceKeys = Object.keys(currentQuiz)
                .filter(k => /^c\d+$/i.test(k) && currentQuiz[k] !== undefined && currentQuiz[k] !== null && String(currentQuiz[k]).trim() !== '')
                .sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10));

            let choicesList = choiceKeys.map(k => ({
                origNum: String(parseInt(k.slice(1), 10)),
                text: currentQuiz[k]
            }));

            if (choicesList.length > 0) {
                inputArea.style.display = 'none';
                choicesArea.style.display = 'block';

                if (choicesList.length >= 3) {
                    for (let i = choicesList.length - 1; i > 0; i--) {
                        const j = Math.floor(Math.random() * (i + 1));
                        [choicesList[i], choicesList[j]] = [choicesList[j], choicesList[i]];
                    }
                }

                let choicesHTML = '';
                choicesList.forEach((choice, idx) => {
                    choicesHTML += `<button class="quiz-btn" onclick="submitMultipleChoice('${choice.origNum}')">${idx + 1}. ${choice.text}</button>`;
                });
                choicesArea.innerHTML = choicesHTML;
            } else {
                const isOX = (currentQuiz.a.toUpperCase() === 'O' || currentQuiz.a.toUpperCase() === 'X');
                if (isOX) {
                    inputArea.style.display = 'none';
                    choicesArea.style.display = 'flex';
                    choicesArea.style.flexDirection = 'column';
                    choicesArea.style.gap = '10px';
                    choicesArea.innerHTML = `
                        <button class="quiz-btn" onclick="submitMultipleChoice('O')" style="font-weight:bold; font-size: 1.5rem; color: #2980b9; margin:0;">O (맞다)</button>
                        <button class="quiz-btn" onclick="submitMultipleChoice('X')" style="font-weight:bold; font-size: 1.5rem; color: #c0392b; margin:0;">X (틀리다)</button>
                    `;
                } else {
                    inputArea.style.display = 'block';
                    choicesArea.style.display = 'none';
                    const ansInput = document.getElementById('quiz-answer-input');
                    ansInput.value = '';
                    ansInput.setAttribute('name', 'quiz_ans_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
                    setTimeout(() => ansInput.focus(), 100);
                }
            }
        }

        function submitQuizAnswer() {
            if (isRescueQuiz && (rescueQuizSubmitted || rescueQuizResolved)) return;
            const ans = document.getElementById('quiz-answer-input').value.trim();
            if(!ans) return;
            checkQuizAnswer(ans);
        }

        function submitMultipleChoice(choiceNum) {
            if (isRescueQuiz && (rescueQuizSubmitted || rescueQuizResolved)) return;
            checkQuizAnswer(choiceNum);
        }

        function checkQuizAnswer(userAnswer) {
            if (!currentQuiz) return;
            if (isRescueQuiz) {
                if (rescueQuizResolved || rescueQuizSubmitted) return;
                rescueQuizSubmitted = true;
                lockRescueQuizInputs();
                stopRescueQuizTimer();
            }
            const isCorrect = (userAnswer.toLowerCase() === currentQuiz.a.toLowerCase());
            quizAttempts++;

            if (isRescueQuiz) {
                if (isCorrect) {
                    playerStats.problemsSolved++;
                    document.getElementById('quiz-input-area').style.display = 'none';
                    document.getElementById('quiz-choices').style.display = 'none';
                    document.getElementById('quiz-abandon-btn').style.display = 'none';
                    document.getElementById('quiz-question').style.display = 'none';
                    document.getElementById('quiz-info-msg').style.display = 'none';

                    const resultMsg = document.getElementById('quiz-result-message');
                    resultMsg.style.color = '#27ae60';
                    resultMsg.innerHTML = `🛡️ 긴급 복구 성공!<br><strong>Lv.${currentLevel} ${getSwordName(currentLevel, currentRoute)}</strong>을(를) 파괴에서 지켜냈습니다!`;

                    const successActions = document.getElementById('quiz-success-actions');
                    successActions.innerHTML = `<button class="quiz-btn" onclick="closeQuiz()" style="background:#27ae60; color:white; margin:0; flex:1;">검 지키고 돌아가기</button>`;
                    successActions.style.display = 'flex';
                    finalizeRescueQuiz(true);
                } else {
                    if (currentQuiz) recordWrongQuiz(currentQuiz);
                    finalizeRescueQuiz(false, '오답');
                }
                return;
            }

            if (isCorrect) {
                playerStats.problemsSolved++;
                let accInfo = getQuizAccuracyInfo();
                if (!isRequiredQuiz) {
                    quizTotalAnswered++;
                    quizTotalCorrect++;
                    accInfo = getQuizAccuracyInfo();
                }
                let reward = 250;
                let mult = Math.max(1, sacrificedLevel / 10);
                const accMult = (!isRequiredQuiz && accInfo.isApplied) ? accInfo.mult : 1.0;
                const eventMult = isDoubleGoldEventActive() ? 2 : 1;
                reward = Math.round(reward * mult * accMult * eventMult * 10) / 10;
                if (isReviewQuiz && currentQuiz) {
                    wrongQuizList = wrongQuizList.filter(item => item.q !== currentQuiz.q);
                    reviewRewardPending = true;
                    updateWrongNoteUI();
                }
                const isInitialRequired = isRequiredQuiz && pendingUnlockTier && pendingUnlockTier.cap === 0;
                
                if (!isInitialRequired && !isReviewQuiz) {
                    addGold(reward);
                    updateGoldUI();
                }
                
                let streakRewardMsg = '';
                if (!isRequiredQuiz && !isReviewQuiz) {
                    totalCorrectAnswers++;
                    if (totalCorrectAnswers === 10) {
                        addLog("🔓 퀴즈 10문제를 맞혀 [🧰 검 파견] 기능이 해금되었습니다!", "c-s");
                    }
                    updateMultiplierUI();
                    quizStreak++;
                    let msg = `[정답] +${reward.toFixed(1)}G! (연속 ${quizStreak}회)`;
                    const streakStep = quizStreak % 15;
                    if (streakStep === 5) {
                        addGold(500);
                        streakRewardMsg = `🎉 ${quizStreak}연속 정답 달성! 보너스 500G를 획득했습니다!`;
                        msg += " 🎉 500 골드 보너스 획득!";
                        addLog(`🔥 ${quizStreak}연속 정답! 보너스 500 골드가 추가 지급되었습니다.`, "c-s");
                        updateGoldUI();
                    } else if (streakStep === 10) {
                        activeBuffs.fail_reduce += 3;
                        streakRewardMsg = `🎉 ${quizStreak}연속 정답 달성! 실패 확률 -10% 버프 +3회 누적! (총 ${activeBuffs.fail_reduce}회)`;
                        msg += ` 🎉 실패 확률 -10% 버프 +3회! (총 ${activeBuffs.fail_reduce}회)`;
                        addLog(`🔥 ${quizStreak}연속 정답! 실패 확률 감소(-10%) 버프 +3회 누적 (총 ${activeBuffs.fail_reduce}회).`, "c-s");
                        updateProbUI();
                    } else if (streakStep === 0) {
                        activeBuffs.success += 3;
                        streakRewardMsg = `🎉 ${quizStreak}연속 정답 달성! 성공 확률 +10% 버프 +3회 누적! (총 ${activeBuffs.success}회)`;
                        msg += ` 🎉 성공 확률 +10% 버프 +3회! (총 ${activeBuffs.success}회)`;
                        addLog(`🔥 ${quizStreak}연속 정답! 성공 확률 증가(+10%) 버프 +3회 누적 (총 ${activeBuffs.success}회).`, "c-s");
                        updateProbUI();
                    }
                    addLog(msg, "c-info");
                } else if (!isInitialRequired) {
                    addLog(`[구간 해금 정답] +${reward.toFixed(1)}G!`, "c-info");
                }

                document.getElementById('quiz-input-area').style.display = 'none';
                document.getElementById('quiz-choices').style.display = 'none';
                document.getElementById('quiz-abandon-btn').style.display = 'none';
                document.getElementById('quiz-question').style.display = 'none'; 
                
                const resultMsg = document.getElementById('quiz-result-message');
                resultMsg.style.color = '#27ae60';
                const successActions = document.getElementById('quiz-success-actions');

                if (isRequiredQuiz && pendingUnlockTier) {
                    document.getElementById('quiz-info-msg').style.display = 'none';
                    if (pendingUnlockTier.cap === 0) {
                        solvedRequiredQs.add(currentQuiz.q);
                        const targetReq = getRequiredQuestionsForUnit(pendingRequiredUnit);
                        const unitRemaining = targetReq.filter(q => !solvedRequiredQs.has(q.q));
                        const allRemaining = getAllRequiredQuestions().filter(q => !solvedRequiredQs.has(q.q));
                        if (unitRemaining.length > 0) {
                            const unitTag = pendingRequiredUnit ? `[${pendingRequiredUnit}] ` : '';
                            addLog(`✅ ${unitTag}[필수 문제 통과] 남은 필수 문제: ${unitRemaining.length}개`, "c-s");
                            resultMsg.innerHTML = `정답입니다!<br>남은 필수 문제: <strong>${unitRemaining.length}개</strong>`;
                            successActions.innerHTML = `
                                <button class="quiz-btn" onclick="startRandomQuiz()" style="background:#27ae60; color:white; margin:0; flex:1;">다음 필수 문제 풀기</button>
                                <button class="quiz-btn" onclick="closeQuiz()" style="background:#e74c3c; color:white; margin:0; flex:1;">닫기</button>
                            `;
                        } else if (allRemaining.length > 0) {
                            addLog(`✅ [${pendingRequiredUnit}] 단원의 필수 문제를 모두 통과했습니다! 다른 단원도 완료해 주세요.`, "c-s");
                            resultMsg.innerHTML = `정답입니다!<br>✅ <strong>${pendingRequiredUnit}</strong> 단원의 필수 문제를 모두 통과했습니다!`;
                            successActions.innerHTML = `<button class="quiz-btn" onclick="closeQuiz()" style="background:#27ae60; color:white; margin:0; flex:1;">다른 단원 풀러 가기</button>`;
                        } else {
                            unlockedTiers.add(0);
                            addGold(500);
                            updateGoldUI();
                            addLog(`🔓 [해금] 모든 필수 문제를 해결하여 강화 화면이 해금되고 500G를 획득했습니다!`, "c-s");
                            resultMsg.innerHTML = `정답입니다!<br>🔓 모든 필수 문제를 해결하여 강화가 해금되었습니다! (+500G)`;
                            successActions.innerHTML = `<button class="quiz-btn" onclick="closeQuiz()" style="background:#27ae60; color:white; margin:0; flex:1;">검 강화하러 가기</button>`;
                        }
                    } else {
                        unlockedTiers.add(pendingUnlockTier.unlockLevel);
                        addLog(`🔓 [해금] ${pendingUnlockTier.cap}단계 구간 해금 문제를 통과했습니다!`, "c-s");
                        resultMsg.innerHTML = `정답입니다! (+${reward}G)<br>🔓 ${pendingUnlockTier.cap}단계 구간이 해금되었습니다!`;
                        successActions.innerHTML = `<button class="quiz-btn" onclick="closeQuiz()" style="background:#27ae60; color:white; margin:0; flex:1;">검 강화하러 가기</button>`;
                    }
                    updateTierLockUI();
                } else if (isReviewQuiz) {
                    const remainCount = wrongQuizList.length;
                    resultMsg.innerHTML = `정답입니다! 오답 노트에서 제거되었습니다.<br><strong>원하는 보상을 선택하세요!</strong>` +
                        (remainCount > 0 ? ` (남은 오답: ${remainCount}개)` : ` 🎉 모든 오답 완료!`);
                    updateQuizAccuracyUI();
                    successActions.innerHTML = `
                        <button class="quiz-btn" onclick="claimReviewReward('gold')" style="background:#f59e0b; color:white; margin:0; flex:1;">💰 400G 받기</button>
                        <button class="quiz-btn" onclick="claimReviewReward('potion')" style="background:#2563eb; color:white; margin:0; flex:1;">⚡ 성공 확률 증가 물약</button>
                    `;
                } else {
                    const accTag = accInfo.isApplied ? ` · 정답률 x${accInfo.mult.toFixed(1)}` : '';
                    resultMsg.innerHTML = streakRewardMsg
                        ? `정답입니다! (+${reward}G${accTag})<br><span style="color:#8e44ad; display:inline-block; margin-top:8px;">${streakRewardMsg}</span>`
                        : `정답입니다! (+${reward}G${accTag})`;
                    updateQuizAccuracyUI();
                    successActions.innerHTML = `
                        <button class="quiz-btn" onclick="startRandomQuiz()" style="background:#27ae60; color:white; margin:0; flex:1;">계속 풀기</button>
                        <button class="quiz-btn" onclick="closeQuiz()" style="background:#e74c3c; color:white; margin:0; flex:1;">그만 풀기</button>
                    `;
                }
                document.getElementById('quiz-streak').innerText = `🔥 연속 정답: ${quizStreak}`;
                updateStreakGaugeUI(true);
                successActions.style.display = 'flex';
                reportLiveStatus('퀴즈 정답', false);
                triggerAutoSave();
            } else {
                if (isRequiredQuiz) {
                    if (currentQuiz) recordWrongQuiz(currentQuiz);
                    if (pendingUnlockTier && pendingUnlockTier.cap === 0) {
                        if (pendingRequiredUnit) {
                            const unitQs = getRequiredQuestionsForUnit(pendingRequiredUnit);
                            unitQs.forEach(q => solvedRequiredQs.delete(q.q));
                            addLog(`[필수 문제 오답] [${pendingRequiredUnit}] 단원 필수 문제를 틀려 1번 문제부터 다시 풀어야 합니다.`, "c-d");
                            document.getElementById('custom-alert-message').innerText = `[${pendingRequiredUnit}] 필수 문제를 틀렸습니다!\n해당 단원 1번 문제부터 다시 풀어주세요.`;
                        } else {
                            solvedRequiredQs.clear();
                            addLog(`[필수 문제 오답] 필수 문제를 틀려 1번 문제부터 다시 풀어야 합니다.`, "c-d");
                            document.getElementById('custom-alert-message').innerText = `필수 문제를 틀렸습니다!\n1번 문제부터 처음부터 다시 풀어주세요.`;
                        }
                        document.getElementById('custom-alert-modal').style.display = 'flex';
                        closeQuiz();
                        triggerAutoSave();
                    } else {
                        currentLevel = Math.max(0, currentLevel - 1);
                        addLog(`[구간 해금 오답] 문제를 틀려 강화 단계가 하락했습니다. (현재 Lv.${currentLevel})`, "c-d");
                        document.getElementById('custom-alert-message').innerText = `구간 해금 문제를 틀려 강화 단계가 하락했습니다.\n(현재 Lv.${currentLevel})`;
                        document.getElementById('custom-alert-modal').style.display = 'flex';
                        syncItemAvailability();
                        updateProbUI();
                        closeQuiz();
                        triggerAutoSave();
                    }
                } else if (quizAttempts === 1) {
                    addLog(`[오답] 틀렸습니다! 한 번의 기회가 더 남았습니다.`, "c-f");
                    document.getElementById('quiz-question').innerHTML = `<span style="color:#e74c3c;">[오답! 마지막 기회입니다]</span><br>Q. ${currentQuiz.q}`;
                    const isOX = (currentQuiz.a.toUpperCase() === 'O' || currentQuiz.a.toUpperCase() === 'X');
                    if (currentQuiz.difficulty === 'easy' && !isOX) {
                        document.getElementById('quiz-answer-input').value = '';
                        document.getElementById('quiz-answer-input').focus();
                    }
                } else {
                    quizTotalAnswered++;
                    quizStreak = 0;
                    addLog(`[오답] 기회를 모두 소진했습니다. 연속 정답이 초기화됩니다.`, "c-f");

                    document.getElementById('quiz-input-area').style.display = 'none';
                    document.getElementById('quiz-choices').style.display = 'none';
                    document.getElementById('quiz-abandon-btn').style.display = 'none';
                    updateQuizAccuracyUI();

                    const resultMsg = document.getElementById('quiz-result-message');
                    resultMsg.style.color = '#c0392b';
                    resultMsg.innerHTML = `❌ 기회를 모두 소진했습니다! (연속 정답 초기화)`;

                    const successActions = document.getElementById('quiz-success-actions');
                    let remainSec = 3;
                    successActions.innerHTML = `<button id="btn-wrong-confirm" class="quiz-btn" disabled style="background:#95a5a6; color:white; margin:0; flex:1; cursor:not-allowed;">⏳ 잠시 대기 중... (${remainSec}초)</button>`;
                    successActions.style.display = 'flex';

                    if (!isRequiredQuiz && !isRescueQuiz && !isReviewQuiz && currentQuiz) {
                        recordWrongQuiz(currentQuiz);
                    }
                    reportLiveStatus('퀴즈 오답', false);
                    clearWrongRevealTimer();
                    wrongRevealTimerId = setInterval(() => {
                        remainSec--;
                        const btn = document.getElementById('btn-wrong-confirm');
                        if (!btn) {
                            clearWrongRevealTimer();
                            return;
                        }
                        if (remainSec > 0) {
                            btn.innerText = `⏳ 잠시 대기 중... (${remainSec}초)`;
                        } else {
                            clearWrongRevealTimer();
                            btn.disabled = false;
                            btn.style.background = '#e74c3c';
                            btn.style.cursor = 'pointer';
                            btn.innerText = '확인 (닫기)';
                            btn.onclick = closeQuiz;
                        }
                    }, 1000);
                    triggerAutoSave();
                }
            }
        }

        /** --- SHOP & MONEY --- */
        function addGold(amount) {
            if (!Number.isFinite(amount) || amount <= 0) return;
            gold = Math.round((gold + amount) * 10) / 10;
            playerStats.totalGoldEarned = Math.round((playerStats.totalGoldEarned + amount) * 10) / 10;
        }

        function updateGoldUI() {
            const formatted = `${Number(gold).toFixed(1)} G`;
            const goldEl = document.getElementById('gold-display');
            if (goldEl) goldEl.innerText = `보유 골드: ${formatted}`;
            const topGoldEl = document.getElementById('top-gold-bar');
            if (topGoldEl) topGoldEl.innerText = `💰 ${formatted}`;
        }

        function switchTab(tab) {
            const tabs = {
                earn: { btn: document.getElementById('tab-earn'), content: document.getElementById('content-earn') },
                shop: { btn: document.getElementById('tab-shop'), content: document.getElementById('content-shop') },
                'sword-shop': { btn: document.getElementById('tab-sword-shop'), content: document.getElementById('content-sword-shop') }
            };

            Object.keys(tabs).forEach(key => {
                const isActive = (key === tab);
                tabs[key].content.style.display = isActive ? 'flex' : 'none';
                tabs[key].btn.classList.toggle('active', isActive);
            });

            if (tab === 'sword-shop') updateSwordShopUI();
        }

        function updateSwordShopUI() {
            const maxReached = Math.max(0, currentLevel, ...Array.from(unlockedLevels));
            [
                { lvl: 10, price: 1500 },
                { lvl: 20, price: 10000 },
                { lvl: 30, price: 30000 }
            ].forEach(item => {
                const nameEl = document.getElementById(`sword-shop-name-${item.lvl}`);
                if (nameEl) {
                    nameEl.innerText = maxReached >= item.lvl
                        ? `🗡️ ${item.lvl}레벨 검 (${getSwordName(item.lvl)})`
                        : `🗡️ ${item.lvl}레벨 검 (???)`;
                }
                const btn = document.getElementById(`btn-buy-sword-${item.lvl}`);
                if (!btn) return;
                if (maxReached >= item.lvl) {
                    btn.disabled = false;
                    btn.innerText = `구매하기 (${item.price.toLocaleString()}G)`;
                    btn.classList.remove('is-locked');
                } else {
                    btn.disabled = true;
                    btn.innerText = `🔒 Lv.${item.lvl} 도달 시 해금 (현재 최고 Lv.${maxReached})`;
                    btn.classList.add('is-locked');
                }
            });
        }

        function buySword(targetLvl, price) {
            if (isAnimating) return;
            const maxReached = Math.max(0, currentLevel, ...Array.from(unlockedLevels));
            if (maxReached < targetLvl) {
                addLog(`🔒 Lv.${targetLvl}에 도달해야 구매할 수 있습니다!`, "c-d");
                return;
            }
            if (gold < price) {
                addLog(`골드가 부족합니다! (${price.toLocaleString()}G 필요)`, "c-d");
                return;
            }

            let storedPrevLevel = null;
            if (currentLevel > 0) {
                const emptyIdx = inventory.indexOf(null);
                if (emptyIdx === -1) {
                    addLog("인벤토리가 가득 차서 현재 검을 보관할 수 없습니다! 인벤토리를 비운 후 구매하세요.", "c-d");
                    document.getElementById('custom-alert-message').innerText = "인벤토리가 가득 차서 검을 구매할 수 없습니다!\n인벤토리에 빈 공간을 만든 후 다시 시도해 주세요.";
                    document.getElementById('custom-alert-modal').style.display = 'flex';
                    return;
                }
                storedPrevLevel = currentLevel;
                inventory[emptyIdx] = { level: storedPrevLevel, route: currentRoute };
            }

            gold -= price;
            gold = Math.round(gold * 10) / 10;
            currentLevel = targetLvl;
            if (targetLvl >= 11 && targetLvl <= 40) {
                unlockedLevels.add(targetLvl);
            } else {
                currentRoute = 'basic';
                unlockSwordRecord(targetLvl, currentRoute);
            }
            syncItemAvailability();
            updateInventoryUI();
            updateGoldUI();
            updateProbUI();
            updateTierLockUI();
            updateSwordShopUI();
            if (storedPrevLevel !== null) {
                addLog(`📦 기존 Lv.${storedPrevLevel} 검을 인벤토리에 보관하고, Lv.${targetLvl} 검을 구매했습니다! (-${price.toLocaleString()}G)`, "c-s");
            } else {
                addLog(`🗡️ 검 상점에서 Lv.${targetLvl} 검을 구매했습니다! (-${price.toLocaleString()}G)`, "c-s");
            }
            if (targetLvl >= 11 && targetLvl <= 40) {
                openRouteSelectModal(targetLvl);
            }
            triggerAutoSave();
        }

        function updateMultiplierUI() {
            let mult = Math.max(1, sacrificedLevel / 10);
            document.getElementById('click-multiplier-display').innerText = `x${mult.toFixed(1)}`;
            document.getElementById('sacrificed-level-display').innerText = sacrificedLevel;
            const minSacEl = document.getElementById('sacrifice-min-level-display');
            if (minSacEl) {
                minSacEl.innerText = Math.max(11, sacrificedLevel + 1);
            }
            const quizBtn = document.getElementById('btn-quiz-gold');
            if (quizBtn) {
                quizBtn.innerHTML = `📝 퀴즈로 돈벌기 (x${mult.toFixed(1)})`;
            }
            
            if (typeof updateDispatchUI === 'function') updateDispatchUI();
        }

        function sacrificeSword() {
            if (isAnimating) return;
            if (currentLevel === 0) {
                addLog("희생할 검이 없습니다. 먼저 강화를 진행하세요!", "c-d");
                return;
            }
            if (currentLevel <= 10) {
                addLog("10단계 이하의 검은 제단에 바칠 수 없습니다!", "c-d");
                document.getElementById('custom-alert-message').innerText = "10단계 이하의 검은 희생할 수 없습니다!\n더 높은 단계로 강화한 후 시도해 주세요.";
                document.getElementById('custom-alert-modal').style.display = 'flex';
                return;
            }
            if (currentLevel <= sacrificedLevel) {
                addLog(`현재 검(Lv.${currentLevel})이 기존 희생 레벨(Lv.${sacrificedLevel})보다 낮거나 같습니다!`, "c-f");
                return;
            }

            const curMult = Math.max(1, sacrificedLevel / 10);
            const nextMult = Math.max(1, currentLevel / 10);
            document.getElementById('sacrifice-confirm-message').innerHTML =
                `정말 <span style="color:#8e44ad;">Lv.${currentLevel} ${getSwordName(currentLevel)}</span>을(를)<br>희생하시겠습니까?<br><br>` +
                `<span style="font-size:1.05rem; color:#e74c3c;">• 현재 검은 0단계로 초기화됩니다.</span><br>` +
                `<span style="font-size:1.05rem; color:#27ae60;">• 돈벌기 배율: x${curMult.toFixed(1)} → x${nextMult.toFixed(1)}</span>`;
            document.getElementById('sacrifice-confirm-modal').style.display = 'flex';
        }

        function closeSacrificeConfirm() {
            document.getElementById('sacrifice-confirm-modal').style.display = 'none';
        }

        function confirmSacrificeSword() {
            closeSacrificeConfirm();
            if (isAnimating || currentLevel <= 10 || currentLevel <= sacrificedLevel) return;

            sacrificedLevel = currentLevel;
            currentLevel = 0;
            syncItemAvailability();
            updateProbUI();
            updateMultiplierUI();
            updateTierLockUI();
            triggerAutoSave();
            
            addLog(`Lv.${sacrificedLevel} 검을 제단에 바쳤습니다! 클릭 배율 증가!`, "c-s");
            document.getElementById('custom-alert-message').innerText = `Lv.${sacrificedLevel} 검을 바쳤습니다!\n돈벌기 효율이 영구적으로 증가합니다.`;
            document.getElementById('custom-alert-modal').style.display = 'flex';
        }

        /** --- IDLE DISPATCH & CLICK HIT (방치형 & 클릭 검 파견) --- */
        let dispatchSwingTimer = null;
        let dispatchFloatTimer = null;

        function clickDispatchedSword() {
            if (isInitialRequiredLocked()) return;
            if (!dispatchedSword || dispatchedSword.level <= 0) return;
            if (totalCorrectAnswers < 10) return;

            playerStats.freeGoldClicks++;
            const mult = Math.max(1, sacrificedLevel / 10);
            const rand = Math.random();

            if (rand < 0.001) {
                items.protect++;
                updateItemUI();
                addLog(`[기적!] 보물 상자에서 '장비 파괴 보호권'을 발견했습니다!`, "c-s");
                triggerDispatchHitAnim(null, '🛡️ 보호권 +1!', '#27ae60');
                triggerAutoSave();
            } else if (rand < 0.004) {
                const earned = Math.round(250 * mult * 10) / 10;
                addGold(earned);
                addLog(`[초대박!] 보물 상자에서 엄청난 금화를 발견했습니다! ${earned.toFixed(1)}골드 획득!`, "c-s");
                triggerDispatchHitAnim(earned, `💎 +${earned.toFixed(1)}G!`, '#8e44ad');
            } else if (rand < 0.054) {
                const earned = Math.round(3 * mult * 10) / 10;
                addGold(earned);
                addLog(`[대박!] 파견 검 타격으로 ${earned.toFixed(1)}골드를 얻었습니다!`, "c-s");
                triggerDispatchHitAnim(earned, `✨ +${earned.toFixed(1)}G!`, '#e67e22');
            } else {
                const earned = Math.round(1 * mult * 10) / 10;
                addGold(earned);
                triggerDispatchHitAnim(earned);
            }

            gold = Math.round(gold * 10) / 10;
            updateGoldUI();
        }

        function getDispatchSpec(level) {
            if (level <= 5) return { intervalMs: 2000, baseGold: 0.5 };
            if (level <= 10) return { intervalMs: 1750, baseGold: 1.0 };
            if (level <= 15) return { intervalMs: 1500, baseGold: 2.0 };
            if (level <= 20) return { intervalMs: 1250, baseGold: 3.5 };
            if (level <= 25) return { intervalMs: 1000, baseGold: 6.0 };
            if (level <= 30) return { intervalMs: 800, baseGold: 10.0 };
            return { intervalMs: 750, baseGold: 15.0 };
        }

        function updateDispatchUI() {
            const badge = document.getElementById('dispatch-status-badge');
            const stage = document.getElementById('dispatch-stage');
            const swordCanvas = document.getElementById('dispatch-sword-canvas');
            const emptyText = document.getElementById('dispatch-empty-text');
            const targetIcon = document.getElementById('dispatch-target-icon');
            const infoEl = document.getElementById('dispatch-info');
            const actionBtn = document.getElementById('btn-dispatch-action');
            const progressBar = document.getElementById('dispatch-progress-bar');
            if (!badge || !actionBtn) return;

            const isDispatchUnlocked = totalCorrectAnswers >= 10;
            const reqLocked = isInitialRequiredLocked();

            if (dispatchedSword && dispatchedSword.level > 0) {
                const lvl = dispatchedSword.level;
                const route = dispatchedSword.route || 'basic';
                const spec = getDispatchSpec(lvl);
                const mult = Math.max(1, sacrificedLevel / 10);
                const goldPerHit = Math.round(spec.baseGold * mult * 10) / 10;
                const perMin = Math.round((goldPerHit * (60000 / spec.intervalMs)) * 10) / 10;

                badge.innerText = `Lv.${lvl} 파견 중`;
                badge.style.color = '#27ae60';
                emptyText.style.display = 'none';
                swordCanvas.style.display = 'block';
                targetIcon.style.display = 'flex';
                if (stage) stage.classList.add('clickable');

                const dctx = swordCanvas.getContext('2d');
                dctx.clearRect(0, 0, swordCanvas.width, swordCanvas.height);
                drawSwordOnContext(dctx, lvl, 30, 45, 0.3, false, route);

                const intervalSecStr = (spec.intervalMs % 100 === 0) ? (spec.intervalMs / 1000).toFixed(1) : (spec.intervalMs / 1000).toFixed(2);
                infoEl.innerHTML = `<strong>Lv.${lvl} ${getSwordName(lvl, route)}</strong><br>${intervalSecStr}초마다 자동 <strong>+${goldPerHit.toFixed(1)}G</strong> (분당 약 ${perMin.toFixed(1)}G · x${mult.toFixed(1)})<br><span style="color:#27ae60; font-weight:bold;">👆 파견된 검 클릭 시 보물 상자 직접 타격! (x${mult.toFixed(1)})</span>`;
                actionBtn.disabled = reqLocked;
                actionBtn.innerText = '📦 파견 검 회수하기';
                actionBtn.classList.add('recall-mode');
                actionBtn.classList.remove('locked-mode');
            } else if (!isDispatchUnlocked) {
                badge.innerText = `🔒 잠금 (${totalCorrectAnswers}/10)`;
                badge.style.color = '#c0392b';
                emptyText.style.display = 'block';
                emptyText.innerText = `🔒 퀴즈 10문제를 맞히면 해금! (${totalCorrectAnswers}/10)`;
                swordCanvas.style.display = 'none';
                targetIcon.style.display = 'none';
                if (stage) stage.classList.remove('clickable');
                if (progressBar) progressBar.style.width = '0%';
                infoEl.innerText = '퀴즈 10문제를 맞히면 검 파견(자동·클릭 골드 획득)이 해금됩니다.';
                actionBtn.disabled = true;
                actionBtn.innerText = `🔒 검 파견 해금 (퀴즈 10개 맞추기 ${totalCorrectAnswers}/10)`;
                actionBtn.classList.remove('recall-mode');
                actionBtn.classList.add('locked-mode');
            } else {
                badge.innerText = '대기 중';
                badge.style.color = '#7f8c8d';
                emptyText.style.display = 'block';
                emptyText.innerText = 'Lv.1 이상의 검을 파견해 보세요!';
                swordCanvas.style.display = 'none';
                targetIcon.style.display = 'none';
                if (stage) stage.classList.remove('clickable');
                if (progressBar) progressBar.style.width = '0%';
                infoEl.innerText = '검을 파견하면 자동 골드 획득 + 검 클릭으로 보물 상자를 직접 타격할 수 있습니다!';
                actionBtn.disabled = reqLocked;
                actionBtn.innerText = '⛏️ 현재 검 파견하기 (Lv.1 이상)';
                actionBtn.classList.remove('recall-mode');
                actionBtn.classList.remove('locked-mode');
            }
        }

        function handleDispatchButton() {
            if (isAnimating || isInitialRequiredLocked()) return;

            if (!dispatchedSword) {
                if (totalCorrectAnswers < 10) {
                    addLog(`🔒 퀴즈 10문제를 맞히면 [검 파견] 기능이 해금됩니다! (${totalCorrectAnswers}/10)`, "c-d");
                    return;
                }
                if (currentLevel <= 0) {
                    addLog("Lv.1 이상의 검만 파견할 수 있습니다!", "c-d");
                    return;
                }
                dispatchedSword = { level: currentLevel, route: currentRoute };
                dispatchElapsedMs = 0;
                const sentLvl = currentLevel;
                const sentName = getSwordName(currentLevel, currentRoute);
                currentLevel = 0;
                currentRoute = 'basic';
                syncItemAvailability();
                updateProbUI();
                updateTierLockUI();
                updateSwordShopUI();
                updateDispatchUI();
                addLog(`🧰 Lv.${sentLvl} ${sentName}을(를) 보물 상자 타격에 파견했습니다!`, "c-s");
                triggerAutoSave();
            } else {
                const recalled = { ...dispatchedSword };
                if (currentLevel === 0) {
                    currentLevel = recalled.level;
                    currentRoute = recalled.route || 'basic';
                    dispatchedSword = null;
                    dispatchElapsedMs = 0;
                    addLog(`📦 파견했던 Lv.${recalled.level} ${getSwordName(recalled.level, recalled.route)}을(를) 회수해 장착했습니다.`, "c-info");
                } else {
                    const emptyIdx = inventory.indexOf(null);
                    if (emptyIdx !== -1) {
                        inventory[emptyIdx] = recalled;
                        dispatchedSword = null;
                        dispatchElapsedMs = 0;
                        addLog(`📦 파견했던 Lv.${recalled.level} 검을 회수해 인벤토리에 보관했습니다.`, "c-info");
                    } else {
                        // 인벤토리가 가득 찬 경우 현재 검과 파견 검을 맞교환
                        dispatchedSword = { level: currentLevel, route: currentRoute };
                        dispatchElapsedMs = 0;
                        currentLevel = recalled.level;
                        currentRoute = recalled.route || 'basic';
                        addLog(`🔄 인벤토리가 가득 차서 현재 검(Lv.${dispatchedSword.level})과 파견 검(Lv.${recalled.level})을 교체했습니다.`, "c-info");
                    }
                }
                syncItemAvailability();
                updateInventoryUI();
                updateProbUI();
                updateTierLockUI();
                updateSwordShopUI();
                updateDispatchUI();
                triggerAutoSave();
            }
        }

        function triggerDispatchHitAnim(earned, customText = null, customColor = null) {
            const swordCanvas = document.getElementById('dispatch-sword-canvas');
            const targetIcon = document.getElementById('dispatch-target-icon');
            const floatEl = document.getElementById('dispatch-float-gold');
            if (dispatchSwingTimer) clearTimeout(dispatchSwingTimer);
            if (swordCanvas) {
                swordCanvas.classList.remove('hit-swing');
                void swordCanvas.offsetWidth;
                swordCanvas.classList.add('hit-swing');
            }
            if (targetIcon) {
                targetIcon.classList.remove('hit-shake');
                void targetIcon.offsetWidth;
                targetIcon.classList.add('hit-shake');
            }
            dispatchSwingTimer = setTimeout(() => {
                if (swordCanvas) swordCanvas.classList.remove('hit-swing');
                if (targetIcon) targetIcon.classList.remove('hit-shake');
            }, 110);

            if (floatEl) {
                if (dispatchFloatTimer) clearTimeout(dispatchFloatTimer);
                floatEl.innerText = customText || `+${Number(earned || 0).toFixed(1)}G`;
                floatEl.style.color = customColor || '#d35400';
                floatEl.classList.remove('show');
                void floatEl.offsetWidth;
                floatEl.classList.add('show');
                dispatchFloatTimer = setTimeout(() => floatEl.classList.remove('show'), 480);
            }
        }

        function updateDispatchTick(dt) {
            if (!dispatchedSword || dispatchedSword.level <= 0) return;
            if (isInitialRequiredLocked()) return;
            const titleScreen = document.getElementById('title-screen');
            if (titleScreen && titleScreen.style.display !== 'none') return;

            const spec = getDispatchSpec(dispatchedSword.level);
            dispatchElapsedMs += Math.min(dt, 1000);

            if (dispatchElapsedMs >= spec.intervalMs) {
                dispatchElapsedMs %= spec.intervalMs;
                const mult = Math.max(1, sacrificedLevel / 10);
                const earned = Math.round(spec.baseGold * mult * 10) / 10;
                addGold(earned);
                updateGoldUI();
                triggerDispatchHitAnim(earned);
            }

            const progressBar = document.getElementById('dispatch-progress-bar');
            if (progressBar) {
                const pct = Math.min(100, (dispatchElapsedMs / spec.intervalMs) * 100);
                progressBar.style.width = `${pct.toFixed(1)}%`;
            }
        }


        function buyItem(type, price, qty = 1) {
            const totalPrice = price * qty;
            const itemNames = {
                success: "성공 확률 증가 물약",
                fail: "실패 확률 감소 물약",
                protect: "장비 파괴 보호권",
                downgrade: "파괴 완화권"
            };
            if (gold >= totalPrice) {
                gold -= totalPrice;
                gold = Math.round(gold * 10) / 10;
                items[type] += qty;
                updateGoldUI();
                updateItemUI();
                addLog(`상점에서 ${itemNames[type] || '아이템'} ${qty}개를 구매했습니다. (-${totalPrice}G)`, "c-info");
                triggerAutoSave();
            } else {
                addLog(`골드가 부족합니다! (${totalPrice}G 필요)`, "c-d");
            }
        }

        /** --- ITEMS --- */
        function syncItemAvailability(silent = false) {
            let changed = false;
            if (currentLevel >= 36 && activeItems.protect) {
                activeItems.protect = false;
                changed = true;
                if (!silent) addLog("⚠️ 36단계 이상에서는 파괴 보호권이 자동으로 해제됩니다.", "c-d");
            }
            if (currentLevel < 15 && activeItems.downgrade) {
                activeItems.downgrade = false;
                changed = true;
                if (!silent) addLog("⚠️ 15단계 미만이 되어 파괴 완화권이 자동으로 해제되었습니다.", "c-m");
            }
            if (changed) updateItemUI();
        }

        function toggleItem(type) {
            if (!activeItems[type]) {
                if (items[type] <= 0) {
                    addLog("수량이 부족하여 활성화할 수 없습니다.", "c-d");
                    return;
                }
                if (type === 'protect' && currentLevel >= 36) {
                    addLog("🚫 36단계 이상에서는 파괴 보호권을 사용할 수 없습니다!", "c-d");
                    return;
                }
                if (type === 'downgrade' && currentLevel < 15) {
                    addLog("🚫 파괴 완화권은 15레벨 검을 강화할 때부터 사용할 수 있습니다!", "c-d");
                    return;
                }
                // 보호권과 파괴 완화권 중복 소모 방지 (상호 배타적 전환)
                if (type === 'protect' && activeItems.downgrade) {
                    activeItems.downgrade = false;
                    addLog("ℹ️ 파괴 보호권 활성화로 파괴 완화권이 자동 해제되었습니다.", "c-m");
                } else if (type === 'downgrade' && activeItems.protect) {
                    activeItems.protect = false;
                    addLog("ℹ️ 파괴 완화권 활성화로 파괴 보호권이 자동 해제되었습니다.", "c-m");
                }
            }
            activeItems[type] = !activeItems[type];
            updateItemUI();
            updateProbUI();
        }

        function updateItemUI() {
            ['success', 'fail', 'protect', 'downgrade'].forEach(type => {
                const btn = document.getElementById(`btn-item-${type}`);
                const countSpan = document.getElementById(`count-${type}`);
                if (countSpan) countSpan.innerText = `${items[type]}개`;
                if (!btn) return;
                const onPill = btn.querySelector('.item-on-pill');
                if (activeItems[type]) {
                    btn.classList.add('active');
                    if (onPill) onPill.innerText = 'ON';
                } else {
                    btn.classList.remove('active');
                    if (onPill) onPill.innerText = 'OFF';
                }
            });
        }

        /** --- PROBABILITY LOGIC --- */
        function getProbabilities() {
            let baseS = 100, baseG = 0, baseM = 0, baseF = 0, baseD = 0;
            
            if (currentLevel <= 5) { baseG = 20; baseS = 70; baseM = 10; baseF = 0; baseD = 0; }
            else if (currentLevel <= 10) { baseG = 10; baseS = 60; baseM = 15; baseF = 15; baseD = 0; }
            else if (currentLevel <= 15) { baseG = 7; baseS = 52; baseM = 25; baseF = 15; baseD = 1; }
            else if (currentLevel <= 20) { baseG = 5; baseS = 45; baseM = 30; baseF = 15; baseD = 5; }
            else if (currentLevel <= 25) { baseG = 5; baseS = 40; baseM = 30; baseF = 20; baseD = 5; }
            else if (currentLevel <= 29) { baseG = 1; baseS = 35; baseM = 30; baseF = 24; baseD = 10; }
            else if (currentLevel <= 35) { baseG = 0; baseS = 25; baseM = 5; baseF = 40; baseD = 30; }
            else { baseG = 0; baseS = 20; baseM = 0; baseF = 40; baseD = 40; }

            if (activeItems.success) {
                baseS += 10;
                if (baseF >= 5) baseF -= 5;
                if (baseD >= 5) baseD -= 5;
            }
            if (activeItems.fail) {
                if (baseF >= 10) { baseF -= 10; baseM += 10; }
                else { baseM += baseF; baseF = 0; }
            }
            if (activeItems.protect && currentLevel < 36) {
                baseM += baseD; 
                baseD = 0;
            }

            if (activeBuffs.success > 0) {
                baseS += 10;
                if (baseF >= 5) baseF -= 5;
                if (baseD >= 5) baseD -= 5;
            }
            if (activeBuffs.fail_reduce > 0) {
                if (baseF >= 10) { baseF -= 10; baseM += 10; }
                else { baseM += baseF; baseF = 0; }
            }

            let offerBonus = 0;
            if (!isFever && offeredInvIdx !== null && inventory[offeredInvIdx] !== null) {
                offerBonus = getInvLevel(inventory[offeredInvIdx]) / 4; // (레벨 / 2) / 2
                baseS += offerBonus;
                const fDrop = Math.min(baseF, offerBonus);
                baseF -= fDrop;
                const rem = offerBonus - fDrop;
                if (rem > 0) {
                    const mDrop = Math.min(baseM, rem);
                    baseM -= mDrop;
                }
            }

            let total = baseS + baseG + baseM + baseF + baseD;
            return {
                great: (baseG / total) * 100,
                success: (baseS / total) * 100,
                maintain: (baseM / total) * 100,
                fail: (baseF / total) * 100,
                destroy: (baseD / total) * 100
            };
        }

        function updateProbUI() {
            const p = getProbabilities();
            const hasOffer = (!isFever && offeredInvIdx !== null && inventory[offeredInvIdx] !== null);
            const offerBonus = hasOffer ? (getInvLevel(inventory[offeredInvIdx]) / 4) : 0;

            const buffBar = document.getElementById('prob-buff-bar');
            if (buffBar) {
                const pills = [];
                if (hasOffer) pills.push(`<span class="prob-buff-pill offer">🔥 재물 Lv.${getInvLevel(inventory[offeredInvIdx])} (+${offerBonus.toFixed(1)}%/-${offerBonus.toFixed(1)}%)</span>`);
                if (activeBuffs.fail_reduce > 0) pills.push(`<span class="prob-buff-pill fail">🛡️ 10연속 실패-10% (${activeBuffs.fail_reduce}회)</span>`);
                if (activeBuffs.success > 0) pills.push(`<span class="prob-buff-pill success">⭐ 15연속 성공+10% (${activeBuffs.success}회)</span>`);
                buffBar.innerHTML = pills.join('');
            }

            const segMap = [
                ['prob-seg-great', p.great],
                ['prob-seg-success', p.success],
                ['prob-seg-maintain', p.maintain],
                ['prob-seg-fail', p.fail],
                ['prob-seg-destroy', p.destroy]
            ];
            segMap.forEach(([id, val]) => {
                const el = document.getElementById(id);
                if (el) el.style.width = `${Math.max(0, val).toFixed(2)}%`;
            });

            const offerSuccessSub = hasOffer ? `<span class="prob-pill-delta">+${offerBonus.toFixed(1)}%</span>` : '';
            const offerFailSub = hasOffer ? `<span class="prob-pill-delta">-${offerBonus.toFixed(1)}%</span>` : '';
            probList.innerHTML = `
                <li class="p-great" title="대성공 (+2단계)"><span class="prob-pill-lbl">대성공</span><span class="prob-pill-val">${p.great.toFixed(1)}%</span></li>
                <li class="p-success" title="성공 (+1단계)"><span class="prob-pill-lbl">성공</span><span class="prob-pill-val">${p.success.toFixed(1)}%</span>${offerSuccessSub}</li>
                <li class="p-maintain" title="유지 (변화 없음)"><span class="prob-pill-lbl">유지</span><span class="prob-pill-val">${p.maintain.toFixed(1)}%</span></li>
                <li class="p-fail" title="실패 (-1단계)"><span class="prob-pill-lbl">실패</span><span class="prob-pill-val">${p.fail.toFixed(1)}%</span>${offerFailSub}</li>
                <li class="p-destroy" title="파괴 (0단계 초기화)"><span class="prob-pill-lbl">파괴</span><span class="prob-pill-val">${p.destroy.toFixed(1)}%</span></li>
            `;
            updateEnhanceBtnUI();
        }

        /** --- ENHANCE LOGIC --- */
        function getEnhanceCost(level = currentLevel) {
            if (level <= 10) return 50;
            if (level <= 20) return 100;
            if (level <= 30) return 200;
            return 500;
        }

        function updateEnhanceBtnUI() {
            if (!btnEnhance) return;
            if (isFever) {
                btnEnhance.innerHTML = '<span class="eb-main">🌈 피버 광클 강화!</span><span class="eb-cost free">무료</span>';
            } else if (freeEnhanceCount > 0) {
                btnEnhance.innerHTML = '<span class="eb-main">🎁 무료 강화!</span><span class="eb-cost free">무료</span>';
            } else {
                const cost = getEnhanceCost(currentLevel);
                btnEnhance.innerHTML = `<span class="eb-main">✨ 강화하기!</span><span class="eb-cost">-${cost}G</span>`;
            }
        }

        function closeEnhanceConfirm() {
            const modal = document.getElementById('enhance-confirm-modal');
            if (modal) modal.style.display = 'none';
        }

        function confirmEnhance() {
            closeEnhanceConfirm();
            triggerEnhance(true);
        }

        function triggerEnhance(confirmed = false) {
            if (getLockedGate(currentLevel)) {
                addLog("🔒 필수 문제를 풀어야 다음 강화 구간으로 넘어갈 수 있습니다!", "c-d");
                updateTierLockUI();
                return;
            }
            if (isAnimating && !isFever) return;
            if (isFever && feverCooldown > 0) return;

            if (!isFever) {
                const isFreeEnhance = freeEnhanceCount > 0;
                const enhanceCost = isFreeEnhance ? 0 : getEnhanceCost(currentLevel);
                if (gold < enhanceCost) {
                    addLog(`강화에 필요한 골드가 부족합니다! (${enhanceCost}G 필요)`, "c-d");
                    return;
                }
                if (!confirmed && currentLevel >= 30) {
                    const p = getProbabilities();
                    const protectStatus = (activeItems.protect && currentLevel < 36)
                        ? '<span style="color:#27ae60;">• 장비 파괴 보호권 적용 중 (파괴 방지)</span>'
                        : (activeItems.downgrade && currentLevel >= 15
                            ? '<span style="color:#e67e22;">• 파괴 완화권 적용 중 (파괴 시 -10단계)</span>'
                            : '<span style="color:#c0392b;">• 파괴 방지 아이템 미적용!</span>');
                    const costLabel = isFreeEnhance ? '무료 (3연패 보너스)' : `${enhanceCost}G`;
                    document.getElementById('enhance-confirm-message').innerHTML =
                        `정말 <span style="color:#2980b9;">Lv.${currentLevel} ${getSwordName(currentLevel)}</span>을(를)<br>강화하시겠습니까?<br><br>` +
                        `<span style="font-size:1.02rem; color:#2c3e50;">• 소모 골드: <strong>${costLabel}</strong> / 파괴 확률: <strong style="color:#c0392b;">${p.destroy.toFixed(1)}%</strong></span><br>` +
                        `<span style="font-size:1.02rem;">${protectStatus}</span>`;
                    document.getElementById('enhance-confirm-modal').style.display = 'flex';
                    return;
                }
                if (isFreeEnhance) {
                    freeEnhanceCount--;
                    addLog("🎁 3연속 실패 보너스(무료 강화)를 사용했습니다!", "c-info");
                    updateEnhanceBtnUI();
                } else {
                    gold -= enhanceCost;
                }
            }
            updateGoldUI();

            isAnimating = true;
            btnEnhance.disabled = true;
            playSfx('HAMMER');
            const p = getProbabilities();
            
            if (isFever) {
                let s = p.success, f = p.fail;
                if (s + f === 0) { s = 50; f = 50; }
                let randFever = Math.random() * (s + f);
                if (randFever < s) { hitEffectResult = 'SUCCESS'; targetLevel = Math.min(40, currentLevel + 1); }
                else { hitEffectResult = 'MAINTAIN'; targetLevel = currentLevel; }
                
                feverCooldown = 500;
                hammerState = 'HIT';
                hitEffectTime = 500;
                resolveResult();
                return;
            }

            let rand = Math.random() * 100;
            if (devForceSuccess) {
                hitEffectResult = 'SUCCESS';
                targetLevel = Math.min(40, currentLevel + 1);
            } else if (rand < p.great) {
                hitEffectResult = 'GREAT'; targetLevel = currentLevel + 2;
                const nextGate = TIER_GATES.find(g => currentLevel < g.cap && targetLevel >= g.cap && !unlockedTiers.has(g.unlockLevel));
                if (nextGate) targetLevel = nextGate.cap;
            } else if (rand < p.great + p.success) {
                hitEffectResult = 'SUCCESS'; targetLevel = currentLevel + 1;
            } else if (rand < p.great + p.success + p.maintain) {
                hitEffectResult = 'MAINTAIN'; targetLevel = currentLevel;
            } else if (rand < p.great + p.success + p.maintain + p.fail) {
                hitEffectResult = 'FAIL'; targetLevel = Math.max(0, currentLevel - 1);
            } else {
                if (activeItems.downgrade && !activeItems.protect && currentLevel >= 15) {
                    hitEffectResult = 'DOWNGRADE';
                    targetLevel = Math.max(0, currentLevel - 10);
                } else {
                    const rescueRoll = Math.random();
                    const isGuaranteedRescue = currentLevel < 30; // 29강 이하: 100% 구원 이벤트 발동 (30강 이상: 기존 확률 유지)
                    const helperProb = isGuaranteedRescue ? 0.20 : RESCUE_HELPER_PROB;
                    const quizProb = isGuaranteedRescue ? 0.60 : RESCUE_QUIZ_PROB;
                    const coinProb = isGuaranteedRescue ? 0.20 : RESCUE_COIN_PROB;
                    if (rescueRoll < helperProb) {
                        hitEffectResult = 'RESCUE_HELPER';
                        targetLevel = currentLevel;
                    } else if (rescueRoll < helperProb + quizProb) {
                        hitEffectResult = 'RESCUE_QUIZ';
                        targetLevel = currentLevel;
                    } else if (isGuaranteedRescue || rescueRoll < helperProb + quizProb + coinProb) {
                        hitEffectResult = 'RESCUE_COIN';
                        targetLevel = currentLevel;
                    } else {
                        hitEffectResult = 'DESTROY';
                        targetLevel = 0;
                    }
                }
            }

            if (activeItems.success) { 
                items.success--; 
                playerStats.itemsUsed++;
                if (items.success <= 0) { activeItems.success = false; addLog("성공 물약을 모두 소모했습니다.", "c-f"); }
            }
            if (activeItems.fail) { 
                items.fail--; 
                playerStats.itemsUsed++;
                if (items.fail <= 0) { activeItems.fail = false; addLog("실패 물약을 모두 소모했습니다.", "c-f"); }
            }
            if (activeItems.protect && currentLevel < 36) { 
                items.protect--; 
                playerStats.itemsUsed++;
                if (items.protect <= 0) { activeItems.protect = false; addLog("보호권을 모두 소모했습니다.", "c-f"); }
            }
            if (activeItems.downgrade && currentLevel >= 15) {
                items.downgrade--;
                playerStats.itemsUsed++;
                if (items.downgrade <= 0) { activeItems.downgrade = false; addLog("파괴 완화권을 모두 소모했습니다.", "c-f"); }
            }
            if (offeredInvIdx !== null && inventory[offeredInvIdx] !== null) {
                const usedLvl = getInvLevel(inventory[offeredInvIdx]);
                inventory[offeredInvIdx] = null;
                offeredInvIdx = null;
                isOfferingMode = false;
                addLog(`🔥 Lv.${usedLvl} 검을 재물로 바쳐 강화에 사용했습니다!`, "c-info");
                updateInventoryUI();
            }
            if (activeBuffs.success > 0 || activeBuffs.fail_reduce > 0) {
                if (activeBuffs.success > 0) activeBuffs.success--;
                if (activeBuffs.fail_reduce > 0) activeBuffs.fail_reduce--;
                const remParts = [];
                if (activeBuffs.fail_reduce > 0) remParts.push(`실패 -10% ${activeBuffs.fail_reduce}회`);
                if (activeBuffs.success > 0) remParts.push(`성공 +10% ${activeBuffs.success}회`);
                if (remParts.length > 0) {
                    addLog(`🔥 퀴즈 연속 정답 버프 적용! (남은 횟수: ${remParts.join(', ')})`, "c-m");
                } else {
                    addLog("🔥 퀴즈 연속 정답 버프가 모두 소모되었습니다.", "c-m");
                }
            }
            
            updateItemUI();
            updateProbUI();
            hammerState = 'SWING_BACK';
            hammerAngle = 0;
            enhanceChargeElapsed = 0;
            reportLiveStatus('강화 시도', false);
        }

        function openRouteSelectModal(lvl = currentLevel) {
            const modal = document.getElementById('route-select-modal');
            if (!modal) return;
            const sub = document.getElementById('route-select-subtitle');
            if (sub) {
                sub.innerHTML = `Lv.${lvl} 도달! 11강~40강(초월구간 포함) 검 루트를 선택하세요.<br>선택한 루트의 검으로 최종 40강까지 강화가 진행됩니다.`;
            }

            const cBasic = document.getElementById('route-preview-basic');
            if (cBasic) {
                const ctxB = cBasic.getContext('2d');
                ctxB.clearRect(0, 0, cBasic.width, cBasic.height);
                drawSwordOnContext(ctxB, lvl, 45, 68, 0.44, false, 'basic');
            }
            const cDong = document.getElementById('route-preview-dongryul');
            if (cDong) {
                const ctxD = cDong.getContext('2d');
                ctxD.clearRect(0, 0, cDong.width, cDong.height);
                drawSwordOnContext(ctxD, lvl, 45, 68, 0.44, false, 'dongryul');
            }
            const cAnime = document.getElementById('route-preview-anime');
            if (cAnime) {
                const ctxA = cAnime.getContext('2d');
                ctxA.clearRect(0, 0, cAnime.width, cAnime.height);
                drawSwordOnContext(ctxA, lvl, 45, 68, 0.44, false, 'anime');
            }
            const animeBadge = document.getElementById('route-anime-lock-badge');
            const animeCard = document.getElementById('route-card-anime');
            if (animeBadge) {
                if (animeRouteUnlocked) {
                    animeBadge.innerText = '✅ 해금 완료 (무료 선택)';
                    animeBadge.style.background = '#e8f8f5';
                    animeBadge.style.color = '#1e8449';
                    animeBadge.style.borderColor = '#27ae60';
                } else if (gold >= ANIME_ROUTE_UNLOCK_COST) {
                    animeBadge.innerText = `🔓 ${ANIME_ROUTE_UNLOCK_COST.toLocaleString()}G 지불 후 해금`;
                    animeBadge.style.background = '#fef9e7';
                    animeBadge.style.color = '#b7950b';
                    animeBadge.style.borderColor = '#f1c40f';
                } else {
                    animeBadge.innerText = `🔒 ${ANIME_ROUTE_UNLOCK_COST.toLocaleString()}G 필요 (골드 부족 · 선택 불가)`;
                    animeBadge.style.background = '#fdedec';
                    animeBadge.style.color = '#c0392b';
                    animeBadge.style.borderColor = '#e74c3c';
                }
            }
            if (animeCard) {
                const lockedByGold = (!animeRouteUnlocked && gold < ANIME_ROUTE_UNLOCK_COST);
                animeCard.disabled = lockedByGold;
                animeCard.title = lockedByGold ? `골드가 부족하여 선택할 수 없습니다. (${ANIME_ROUTE_UNLOCK_COST.toLocaleString()}G 필요)` : '';
            }

            const updateClubCardUI = (canvasId, cardId, badgeId, routeKey) => {
                const cEl = document.getElementById(canvasId);
                if (cEl) {
                    const ctxC = cEl.getContext('2d');
                    ctxC.clearRect(0, 0, cEl.width, cEl.height);
                    drawSwordOnContext(ctxC, lvl, 45, 68, 0.44, false, routeKey);
                }
                const cardEl = document.getElementById(cardId);
                const badgeEl = document.getElementById(badgeId);
                const isUnlocked = (routeKey === 'club2') ? club2RouteUnlocked : clubRouteUnlocked;
                const lockedByGold = (!isUnlocked && gold < CLUB_ROUTE_UNLOCK_COST);
                if (badgeEl) {
                    if (isUnlocked) {
                        badgeEl.innerText = '✅ 해금 완료 (무료 선택)';
                        badgeEl.style.background = '#e8f8f5';
                        badgeEl.style.color = '#1e8449';
                        badgeEl.style.borderColor = '#27ae60';
                    } else if (gold >= CLUB_ROUTE_UNLOCK_COST) {
                        badgeEl.innerText = `🔓 ${CLUB_ROUTE_UNLOCK_COST.toLocaleString()}G 지불 후 해금`;
                        badgeEl.style.background = '#fef9e7';
                        badgeEl.style.color = '#b7950b';
                        badgeEl.style.borderColor = '#f1c40f';
                    } else {
                        badgeEl.innerText = `🔒 ${CLUB_ROUTE_UNLOCK_COST.toLocaleString()}G 필요 (골드 부족)`;
                        badgeEl.style.background = '#fdedec';
                        badgeEl.style.color = '#c0392b';
                        badgeEl.style.borderColor = '#e74c3c';
                    }
                }
                if (cardEl) {
                    cardEl.disabled = lockedByGold;
                    cardEl.title = lockedByGold ? `골드가 부족하여 선택할 수 없습니다. (${CLUB_ROUTE_UNLOCK_COST.toLocaleString()}G 필요)` : '';
                }
            };
            updateClubCardUI('route-preview-club', 'route-card-club', 'route-club-lock-badge', 'club');
            updateClubCardUI('route-preview-club2', 'route-card-club2', 'route-club2-lock-badge', 'club2');
            modal.style.display = 'flex';
        }

        function selectRoute(route) {
            if (route === 'club' && !clubRouteUnlocked) {
                if (gold < CLUB_ROUTE_UNLOCK_COST) {
                    const lack = Math.ceil(CLUB_ROUTE_UNLOCK_COST - gold);
                    addLog(`🔒 동아리루트A 해금에는 ${CLUB_ROUTE_UNLOCK_COST.toLocaleString()}G가 필요합니다! (${lack.toLocaleString()}G 부족)`, 'c-d');
                    document.getElementById('custom-alert-message').innerText = `동아리루트A 해금에는 ${CLUB_ROUTE_UNLOCK_COST.toLocaleString()}G가 필요합니다!
(현재 보유 골드: ${Number(gold).toFixed(1)}G)`;
                    document.getElementById('custom-alert-modal').style.display = 'flex';
                    return;
                }
                gold = Math.round((gold - CLUB_ROUTE_UNLOCK_COST) * 10) / 10;
                clubRouteUnlocked = true;
                updateGoldUI();
                addLog(`🔓 ${CLUB_ROUTE_UNLOCK_COST.toLocaleString()}G를 지불하여 [🎨 동아리루트A]를 영구 해금했습니다!`, 'c-s');
            }
            if (route === 'club2' && !club2RouteUnlocked) {
                if (gold < CLUB_ROUTE_UNLOCK_COST) {
                    const lack = Math.ceil(CLUB_ROUTE_UNLOCK_COST - gold);
                    addLog(`🔒 동아리루트B 해금에는 ${CLUB_ROUTE_UNLOCK_COST.toLocaleString()}G가 필요합니다! (${lack.toLocaleString()}G 부족)`, 'c-d');
                    document.getElementById('custom-alert-message').innerText = `동아리루트B 해금에는 ${CLUB_ROUTE_UNLOCK_COST.toLocaleString()}G가 필요합니다!
(현재 보유 골드: ${Number(gold).toFixed(1)}G)`;
                    document.getElementById('custom-alert-modal').style.display = 'flex';
                    return;
                }
                gold = Math.round((gold - CLUB_ROUTE_UNLOCK_COST) * 10) / 10;
                club2RouteUnlocked = true;
                updateGoldUI();
                addLog(`🔓 ${CLUB_ROUTE_UNLOCK_COST.toLocaleString()}G를 지불하여 [🎨 동아리루트B]를 영구 해금했습니다!`, 'c-s');
            }
            if (route === 'anime' && !animeRouteUnlocked) {
                if (gold < ANIME_ROUTE_UNLOCK_COST) {
                    const lack = Math.ceil(ANIME_ROUTE_UNLOCK_COST - gold);
                    addLog(`🔒 애니루트 해금에는 ${ANIME_ROUTE_UNLOCK_COST.toLocaleString()}G가 필요합니다! (${lack.toLocaleString()}G 부족)`, 'c-d');
                    document.getElementById('custom-alert-message').innerText = `애니루트 해금에는 ${ANIME_ROUTE_UNLOCK_COST.toLocaleString()}G가 필요합니다!
(현재 보유 골드: ${Number(gold).toFixed(1)}G)`;
                    document.getElementById('custom-alert-modal').style.display = 'flex';
                    return;
                }
                gold = Math.round((gold - ANIME_ROUTE_UNLOCK_COST) * 10) / 10;
                animeRouteUnlocked = true;
                updateGoldUI();
                addLog(`🔓 ${ANIME_ROUTE_UNLOCK_COST.toLocaleString()}G를 지불하여 [🎬 애니루트]를 영구 해금했습니다!`, 'c-s');
            }
            currentRoute = (route === 'dongryul' || route === 'anime' || route === 'club' || route === 'club2') ? route : 'basic';
            unlockSwordRecord(currentLevel, currentRoute);
            const modal = document.getElementById('route-select-modal');
            if (modal) modal.style.display = 'none';
            const routeLabel = currentRoute === 'dongryul' ? '✨ 동율루트' : (currentRoute === 'anime' ? '🎬 애니루트' : (currentRoute === 'club' ? '🎨 동아리루트A' : (currentRoute === 'club2' ? '🎨 동아리루트B' : '⚔️ 기본루트')));
            addLog(`🔀 [${routeLabel}] 선택 완료! Lv.${currentLevel} ${getSwordName(currentLevel, currentRoute)} 획득!`, 'c-info');
            updateSwordShopUI();
            if (typeof updateDevPanelUI === 'function') updateDevPanelUI();
            triggerAutoSave();
        }

        const DESTROY_REWARD_INTERVAL = 5;

        function recordDestroyAndCheckReward() {
            playerStats.destroyCount++;
            const count = playerStats.destroyCount;
            if (count > 0 && count % DESTROY_REWARD_INTERVAL === 0) {
                items.protect++;
                updateItemUI();
                addLog(`🎁 [파괴 ${count}회 보상!] 누적 파괴 ${count}회 달성으로 '장비 파괴 보호권' 1개를 지급받았습니다!`, 'c-s');
                return true;
            }
            const progress = count % DESTROY_REWARD_INTERVAL;
            addLog(`🛡️ 누적 파괴 ${count}회 (보호권 지급까지 ${progress}/${DESTROY_REWARD_INTERVAL})`, 'c-m');
            return false;
        }

        function generateRescueCracks() {
            const branches = [];
            const count = 6;
            for (let i = 0; i < count; i++) {
                const baseAngle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
                const pts = [{ x: (Math.random() - 0.5) * 14, y: (Math.random() - 0.5) * 28 }];
                let curX = pts[0].x, curY = pts[0].y;
                const segs = 4 + Math.floor(Math.random() * 2);
                for (let s = 0; s < segs; s++) {
                    const ang = baseAngle + (Math.random() - 0.5) * 0.7;
                    const len = 18 + Math.random() * 20;
                    curX += Math.cos(ang) * len;
                    curY += Math.sin(ang) * len;
                    pts.push({ x: curX, y: curY });
                }
                branches.push(pts);
            }
            return branches;
        }

        function generateRescueSparkles(routeKey) {
            const palette = routeKey === 'dongryul'
                ? ['#c084fc', '#fde047', '#ffffff', '#e879f9']
                : (routeKey === 'anime'
                    ? ['#fb7185', '#fde047', '#ffffff', '#f97316']
                    : ((routeKey === 'club' || routeKey === 'club2')
                        ? ['#4ade80', '#fde047', '#ffffff', '#2dd4bf']
                        : ['#38bdf8', '#fde047', '#ffffff', '#7dd3fc']));
            const arr = [];
            for (let i = 0; i < 24; i++) {
                const ang = Math.random() * Math.PI * 2;
                const dist = 16 + Math.random() * 98;
                arr.push({
                    x: Math.cos(ang) * dist,
                    y: Math.sin(ang) * dist,
                    vy: -(35 + Math.random() * 65),
                    size: 2.5 + Math.random() * 3.5,
                    color: palette[i % palette.length],
                    phase: Math.random() * Math.PI * 2
                });
            }
            return arr;
        }

        function generateRescueShards() {
            const colors = ['#f8fafc', '#cbd5e1', '#94a3b8', '#ef4444', '#fca5a5', '#334155'];
            const shards = [];
            for (let i = 0; i < 20; i++) {
                const ang = (Math.PI * 2 * i) / 20 + (Math.random() - 0.5) * 0.3;
                const speed = 220 + Math.random() * 260;
                const r = 6 + Math.random() * 10;
                shards.push({
                    x: (Math.random() - 0.5) * 26,
                    y: (Math.random() - 0.5) * 70,
                    vx: Math.cos(ang) * speed,
                    vy: Math.sin(ang) * speed - 30,
                    rot: Math.random() * Math.PI * 2,
                    vr: (Math.random() - 0.5) * 14,
                    size: r,
                    color: colors[i % colors.length],
                    jitterPhase: Math.random() * Math.PI * 2
                });
            }
            return shards;
        }

        function startRescueHelperAnim() {
            const routeKey = (currentRoute === 'dongryul' || currentRoute === 'anime' || currentRoute === 'club' || currentRoute === 'club2') ? currentRoute : 'basic';
            hammerState = 'RESCUE_HELPER_ANIM';
            rescueAnimElapsed = 0;
            rescueAnimDuration = 1050;
            rescueAnimStage2Played = false;
            rescueCracks = generateRescueCracks();
            rescueSparkles = generateRescueSparkles(routeKey);
            rescueShards = [];
            wasSuspense = false;
            playSfx('CRACK');
        }

        function completeRescueHelper() {
            playerStats.enhanceCount++;
            playerStats.maintainCount++;
            playerStats.rescueHelperCount = (playerStats.rescueHelperCount || 0) + 1;
            playerStats.rescueCount = playerStats.rescueHelperCount + (playerStats.rescueQuizCount || 0) + (playerStats.rescueCoinCount || 0);
            maintainStreak = 0;
            const routeKey = (currentRoute === 'dongryul' || currentRoute === 'anime' || currentRoute === 'club' || currentRoute === 'club2') ? currentRoute : 'basic';
            const helper = ROUTE_RESCUE_HELPERS[routeKey];
            const quote = helper.quotes[Math.floor(Math.random() * helper.quotes.length)];
            hammerState = 'HIT';
            hitEffectTime = 350;
            rescueCracks = [];
            rescueSparkles = [];
            addLog(`🛡️ [${helper.name} 난입!] "${quote}" (Lv.${currentLevel} 파괴 무효화!)`, 'c-s');
            openRescueHelperModal(helper, quote, currentLevel, routeKey);
            syncItemAvailability();
            updateProbUI();
            updateTierLockUI();
            updateSwordShopUI();
            if (typeof updateDevPanelUI === 'function') updateDevPanelUI();
            triggerAutoSave();
        }

        function startRescueQuizAnim() {
            hammerState = 'RESCUE_QUIZ_ANIM';
            rescueAnimElapsed = 0;
            rescueAnimDuration = 1050;
            rescueAnimStage2Played = false;
            rescueCracks = generateRescueCracks();
            rescueShards = generateRescueShards();
            rescueSparkles = [];
            wasSuspense = false;
            playSfx('CRACK');
        }

        function drawRescueHelperBarrierAnim(ctx, swordX, swordY, elapsed, duration, dt) {
            const routeKey = (currentRoute === 'dongryul' || currentRoute === 'anime' || currentRoute === 'club' || currentRoute === 'club2') ? currentRoute : 'basic';
            const theme = routeKey === 'dongryul'
                ? { main: '#a855f7', light: '#e9d5ff', rgb: '168, 85, 247' }
                : (routeKey === 'anime'
                    ? { main: '#f43f5e', light: '#fecdd3', rgb: '244, 63, 94' }
                    : ((routeKey === 'club' || routeKey === 'club2')
                        ? { main: '#22c55e', light: '#bbf7d0', rgb: '34, 197, 94' }
                        : { main: '#38bdf8', light: '#bae6fd', rgb: '56, 189, 248' }));

            const splitMs = 380;
            ctx.save();

            if (elapsed < splitMs) {
                // Phase 1: 파괴 직전 균열 페이크
                const p1 = Math.min(1, elapsed / splitMs);
                const vig = ctx.createRadialGradient(swordX, swordY, 45, swordX, swordY, 260);
                vig.addColorStop(0, 'rgba(220, 38, 38, 0)');
                vig.addColorStop(1, `rgba(185, 28, 28, ${0.34 * p1})`);
                ctx.fillStyle = vig;
                ctx.fillRect(0, 0, canvas.width, canvas.height);

                ctx.save();
                ctx.translate(swordX, swordY);
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                rescueCracks.forEach(pts => {
                    const maxSeg = Math.max(1, Math.floor(p1 * (pts.length - 1)));
                    const frac = (p1 * (pts.length - 1)) - maxSeg;
                    ctx.beginPath();
                    ctx.moveTo(pts[0].x, pts[0].y);
                    for (let i = 1; i <= maxSeg && i < pts.length; i++) {
                        ctx.lineTo(pts[i].x, pts[i].y);
                    }
                    if (maxSeg + 1 < pts.length && frac > 0) {
                        const a = pts[maxSeg], b = pts[maxSeg + 1];
                        ctx.lineTo(a.x + (b.x - a.x) * frac, a.y + (b.y - a.y) * frac);
                    }
                    ctx.strokeStyle = 'rgba(239, 68, 68, 0.78)';
                    ctx.lineWidth = 5.5;
                    ctx.stroke();
                    ctx.strokeStyle = '#0f172a';
                    ctx.lineWidth = 2.4;
                    ctx.stroke();
                });
                ctx.restore();
            } else {
                // Phase 2: 빛의 방벽 전개 & 균열 회복
                const p2 = Math.min(1, (elapsed - splitMs) / (duration - splitMs));
                const easeOut = 1 - Math.pow(1 - p2, 3);
                const radius = 18 + easeOut * 126;

                // 1) 빛의 방벽 오라 + 육각 마법진 링
                ctx.save();
                ctx.translate(swordX, swordY);

                const aura = ctx.createRadialGradient(0, 0, radius * 0.15, 0, 0, radius);
                aura.addColorStop(0, `rgba(254, 240, 138, ${0.34 * (1 - p2 * 0.35)})`);
                aura.addColorStop(0.65, `rgba(${theme.rgb}, ${0.26 * (1 - p2 * 0.25)})`);
                aura.addColorStop(1, `rgba(${theme.rgb}, 0)`);
                ctx.fillStyle = aura;
                ctx.beginPath();
                ctx.arc(0, 0, radius, 0, Math.PI * 2);
                ctx.fill();

                // 외곽 빛의 방벽 원
                ctx.strokeStyle = `rgba(${theme.rgb}, ${0.95 - p2 * 0.2})`;
                ctx.lineWidth = 5.5 - p2 * 2;
                ctx.beginPath();
                ctx.arc(0, 0, radius, 0, Math.PI * 2);
                ctx.stroke();

                ctx.strokeStyle = `rgba(254, 240, 138, ${0.9 - p2 * 0.25})`;
                ctx.lineWidth = 2.4;
                ctx.beginPath();
                ctx.arc(0, 0, radius * 0.88, 0, Math.PI * 2);
                ctx.stroke();

                // 회전하는 육각형 방벽 패턴
                ctx.save();
                ctx.rotate(p2 * 1.15);
                ctx.strokeStyle = `rgba(255, 255, 255, ${0.65 * (1 - p2 * 0.35)})`;
                ctx.lineWidth = 2;
                ctx.beginPath();
                for (let i = 0; i < 6; i++) {
                    const a = (Math.PI / 3) * i;
                    const hx = Math.cos(a) * (radius * 0.94);
                    const hy = Math.sin(a) * (radius * 0.94);
                    if (i === 0) ctx.moveTo(hx, hy);
                    else ctx.lineTo(hx, hy);
                }
                ctx.closePath();
                ctx.stroke();
                ctx.restore();

                // 2) 황금빛으로 변하며 서서히 치유·소멸하는 균열
                const healAlpha = Math.max(0, 1 - p2 * 1.45);
                if (healAlpha > 0) {
                    ctx.lineCap = 'round';
                    ctx.lineJoin = 'round';
                    rescueCracks.forEach(pts => {
                        ctx.beginPath();
                        ctx.moveTo(pts[0].x, pts[0].y);
                        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
                        ctx.strokeStyle = `rgba(254, 240, 138, ${healAlpha * 0.95})`;
                        ctx.lineWidth = 6 * healAlpha + 1;
                        ctx.stroke();
                        ctx.strokeStyle = `rgba(255, 255, 255, ${healAlpha})`;
                        ctx.lineWidth = 2.4 * healAlpha;
                        ctx.stroke();
                    });
                }

                // 3) 위로 피어오르는 회복 빛 입자
                rescueSparkles.forEach(sp => {
                    sp.y += sp.vy * (dt / 1000);
                    const tw = 0.55 + 0.45 * Math.sin(elapsed * 0.02 + sp.phase);
                    ctx.save();
                    ctx.translate(sp.x, sp.y);
                    ctx.globalAlpha = Math.max(0, (1 - p2 * 0.4) * tw);
                    ctx.fillStyle = sp.color;
                    ctx.beginPath();
                    ctx.moveTo(0, -sp.size * 1.4);
                    ctx.lineTo(sp.size * 0.45, -sp.size * 0.45);
                    ctx.lineTo(sp.size * 1.4, 0);
                    ctx.lineTo(sp.size * 0.45, sp.size * 0.45);
                    ctx.lineTo(0, sp.size * 1.4);
                    ctx.lineTo(-sp.size * 0.45, sp.size * 0.45);
                    ctx.lineTo(-sp.size * 1.4, 0);
                    ctx.lineTo(-sp.size * 0.45, -sp.size * 0.45);
                    ctx.closePath();
                    ctx.fill();
                    ctx.restore();
                });

                ctx.restore();

                // 4) 전환 순간 짧은 섬광
                if (p2 < 0.25) {
                    ctx.fillStyle = `rgba(255, 255, 255, ${(1 - p2 / 0.25) * 0.55})`;
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                }

                // 5) 하단 상태 배너
                const textAlpha = Math.min(1, p2 * 2.5);
                ctx.save();
                ctx.globalAlpha = textAlpha;
                ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
                ctx.strokeStyle = theme.main;
                ctx.lineWidth = 2.5;
                const bx = canvas.width / 2 - 120, by = 382 - easeOut * 8, bw = 240, bh = 38;
                ctx.beginPath();
                ctx.roundRect ? ctx.roundRect(bx, by, bw, bh, 10) : ctx.rect(bx, by, bw, bh);
                ctx.fill();
                ctx.stroke();
                ctx.font = "bold 17px 'Noto Sans KR', sans-serif";
                ctx.fillStyle = '#fef08a';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('🛡️ 빛의 방벽 전개 · 파괴 무효화!', canvas.width / 2, by + bh / 2);
                ctx.restore();
            }

            ctx.restore();
        }

        function drawRescueQuizTimeStopAnim(ctx, swordX, swordY, elapsed, duration, dt, isFrozenHold = false) {
            const splitMs = 360;
            const p2 = isFrozenHold ? 1 : Math.max(0, Math.min(1, (elapsed - splitMs) / (duration - splitMs)));
            const isFreezePhase = isFrozenHold || elapsed >= splitMs;

            // 1) 시간 이동 계수: 0~360ms 정상 속도, 360~470ms 급감속 후 완전 정지
            let timeScale = 1;
            if (isFrozenHold) {
                timeScale = 0;
            } else if (elapsed >= splitMs) {
                timeScale = Math.max(0, 1 - (elapsed - splitMs) / 110);
            }

            ctx.save();

            // 2) 시간 정지 암전 & 붉은 비네트
            const vigAlpha = isFrozenHold ? 0.44 : (isFreezePhase ? (0.26 + Math.min(1, p2 * 1.4) * 0.24) : (0.26 * (elapsed / splitMs)));
            const vig = ctx.createRadialGradient(swordX, swordY, 55, swordX, swordY, 270);
            vig.addColorStop(0, 'rgba(15, 23, 42, 0)');
            vig.addColorStop(0.65, `rgba(30, 27, 75, ${vigAlpha * 0.55})`);
            vig.addColorStop(1, `rgba(153, 27, 27, ${vigAlpha})`);
            ctx.fillStyle = vig;
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            // 3) 검 위 균열선 (파괴 직전 맥동)
            ctx.save();
            ctx.translate(swordX, swordY);
            const crackProg = isFreezePhase ? 1 : Math.min(1, elapsed / splitMs);
            const pulse = 0.65 + 0.35 * Math.sin(Date.now() * 0.018);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            rescueCracks.forEach(pts => {
                const maxSeg = Math.max(1, Math.floor(crackProg * (pts.length - 1)));
                ctx.beginPath();
                ctx.moveTo(pts[0].x, pts[0].y);
                for (let i = 1; i <= maxSeg && i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
                ctx.strokeStyle = `rgba(239, 68, 68, ${0.85 * pulse})`;
                ctx.lineWidth = 5;
                ctx.stroke();
                ctx.strokeStyle = '#0f172a';
                ctx.lineWidth = 2.2;
                ctx.stroke();
            });

            // 4) 시간 정지 파동 링 (360ms 시점에 퍼져나가며 정지)
            if (isFreezePhase) {
                const ringEase = 1 - Math.pow(1 - Math.min(1, p2 * 1.6), 3);
                const ringR = 25 + ringEase * 145;
                ctx.strokeStyle = `rgba(248, 113, 113, ${isFrozenHold ? 0.35 : (0.85 - ringEase * 0.45)})`;
                ctx.lineWidth = 3;
                ctx.setLineDash([12, 8]);
                ctx.beginPath();
                ctx.arc(0, 0, ringR, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
            }

            // 5) 튀어나오다 공중에 멈춘 검 파편들
            const sec = Math.min(dt, 50) / 1000;
            rescueShards.forEach(sh => {
                if (timeScale > 0) {
                    sh.x += sh.vx * sec * timeScale;
                    sh.y += sh.vy * sec * timeScale;
                    sh.vy += 420 * sec * timeScale;
                    sh.rot += sh.vr * sec * timeScale;
                }
                const jx = (timeScale === 0) ? Math.sin(Date.now() * 0.05 + sh.jitterPhase) * 1.2 : 0;
                const jy = (timeScale === 0) ? Math.cos(Date.now() * 0.06 + sh.jitterPhase) * 1.2 : 0;
                ctx.save();
                ctx.translate(sh.x + jx, sh.y + jy);
                ctx.rotate(sh.rot);
                ctx.fillStyle = sh.color;
                ctx.strokeStyle = '#0f172a';
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.moveTo(0, -sh.size);
                ctx.lineTo(sh.size * 0.7, sh.size * 0.3);
                ctx.lineTo(-sh.size * 0.55, sh.size * 0.8);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            });
            ctx.restore();

            // 6) 시간 정지 발동 순간 역광 플래시
            if (!isFrozenHold && elapsed >= splitMs && elapsed < splitMs + 140) {
                const fl = 1 - (elapsed - splitMs) / 140;
                ctx.fillStyle = `rgba(254, 202, 202, ${fl * 0.45})`;
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            }

            // 7) 하단 긴급 정지 배너
            if (isFreezePhase) {
                ctx.save();
                ctx.globalAlpha = isFrozenHold ? 0.9 : Math.min(1, p2 * 3);
                ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
                ctx.strokeStyle = '#facc15';
                ctx.lineWidth = 2.5;
                const bx = canvas.width / 2 - 130, by = 376, bw = 260, bh = 38;
                ctx.beginPath();
                ctx.roundRect ? ctx.roundRect(bx, by, bw, bh, 10) : ctx.rect(bx, by, bw, bh);
                ctx.fill();
                ctx.stroke();
                ctx.font = "bold 17px 'Noto Sans KR', sans-serif";
                ctx.fillStyle = '#fef08a';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('⏱️ 파편 정지! 긴급 복구 퀴즈!', canvas.width / 2, by + bh / 2);
                ctx.restore();
            }

            ctx.restore();
        }

        function startRescueCoinAnim() {
            hammerState = 'RESCUE_COIN_ANIM';
            rescueAnimElapsed = 0;
            rescueAnimDuration = 950;
            rescueAnimStage2Played = false;
            rescueCracks = generateRescueCracks();
            rescueSparkles = [];
            rescueShards = [];
            wasSuspense = false;
            playSfx('CRACK');
        }

        function drawRescueCoinIntroAnim(ctx, swordX, swordY, elapsed, duration, isHold = false) {
            const splitMs = 360;
            const p2 = isHold ? 1 : Math.max(0, Math.min(1, (elapsed - splitMs) / (duration - splitMs)));
            const isCoinPhase = isHold || elapsed >= splitMs;

            ctx.save();

            // 배경 비네트 (Phase 1 붉음 -> Phase 2 황금빛 운명)
            const vig = ctx.createRadialGradient(swordX, swordY, 50, swordX, swordY, 265);
            if (!isCoinPhase) {
                const p1 = Math.min(1, elapsed / splitMs);
                vig.addColorStop(0, 'rgba(220, 38, 38, 0)');
                vig.addColorStop(1, `rgba(185, 28, 28, ${0.32 * p1})`);
            } else {
                vig.addColorStop(0, 'rgba(254, 240, 138, 0.18)');
                vig.addColorStop(1, `rgba(180, 83, 9, ${isHold ? 0.34 : (0.22 + p2 * 0.16)})`);
            }
            ctx.fillStyle = vig;
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            ctx.save();
            ctx.translate(swordX, swordY);

            // Phase 1 균열 (Phase 2에서는 은은하게 유지)
            const crackProg = isCoinPhase ? 1 : Math.min(1, elapsed / splitMs);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            rescueCracks.forEach(pts => {
                const maxSeg = Math.max(1, Math.floor(crackProg * (pts.length - 1)));
                ctx.beginPath();
                ctx.moveTo(pts[0].x, pts[0].y);
                for (let i = 1; i <= maxSeg && i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
                ctx.strokeStyle = isCoinPhase ? 'rgba(250, 204, 21, 0.65)' : 'rgba(239, 68, 68, 0.8)';
                ctx.lineWidth = 4.8;
                ctx.stroke();
                ctx.strokeStyle = '#0f172a';
                ctx.lineWidth = 2;
                ctx.stroke();
            });

            // Phase 2: 회전하는 황금 동전 등장 연출
            if (isCoinPhase) {
                const ease = 1 - Math.pow(1 - p2, 3);
                const spinScaleX = Math.max(0.18, Math.abs(Math.cos((isHold ? Date.now() * 0.006 : p2 * Math.PI * 3))));
                const r = 16 + ease * 26;

                ctx.save();
                ctx.scale(spinScaleX, 1);
                ctx.fillStyle = '#facc15';
                ctx.strokeStyle = '#92400e';
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.strokeStyle = '#fef9c3';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }

            ctx.restore();

            // 전환 섬광
            if (!isHold && elapsed >= splitMs && elapsed < splitMs + 140) {
                const fl = 1 - (elapsed - splitMs) / 140;
                ctx.fillStyle = `rgba(254, 249, 195, ${fl * 0.5})`;
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            }

            // 하단 상태 배너
            if (isCoinPhase) {
                ctx.save();
                ctx.globalAlpha = isHold ? 0.92 : Math.min(1, p2 * 3);
                ctx.fillStyle = 'rgba(120, 53, 15, 0.92)';
                ctx.strokeStyle = '#fde047';
                ctx.lineWidth = 2.5;
                const bx = canvas.width / 2 - 130, by = 376, bw = 260, bh = 38;
                ctx.beginPath();
                ctx.roundRect ? ctx.roundRect(bx, by, bw, bh, 10) : ctx.rect(bx, by, bw, bh);
                ctx.fill();
                ctx.stroke();
                ctx.font = "bold 17px 'Noto Sans KR', sans-serif";
                ctx.fillStyle = '#fef08a';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('🪙 운명의 동전 뒤집기 발동!', canvas.width / 2, by + bh / 2);
                ctx.restore();
            }

            ctx.restore();
        }

        function resolveResult() {
            if (hitEffectResult === 'RESCUE_HELPER') {
                startRescueHelperAnim();
                return;
            }

            if (hitEffectResult === 'RESCUE_COIN') {
                startRescueCoinAnim();
                return;
            }

            if (hitEffectResult === 'RESCUE_QUIZ') {
                const hasQuestions = window.quizData && (
                    (Array.isArray(window.quizData.easy) && window.quizData.easy.length > 0) ||
                    (Array.isArray(window.quizData.medium) && window.quizData.medium.length > 0) ||
                    (Array.isArray(window.quizData.hard) && window.quizData.hard.length > 0)
                );
                if (hasQuestions) {
                    startRescueQuizAnim();
                    return;
                } else {
                    hitEffectResult = 'DESTROY';
                    targetLevel = 0;
                }
            }

            const prevLevel = currentLevel;
            currentLevel = targetLevel;
            const enteredBranch = (prevLevel <= 10 && currentLevel >= 11 && currentLevel <= 40);
            if (currentLevel <= 10) {
                currentRoute = 'basic';
                unlockSwordRecord(currentLevel, currentRoute);
            } else if (!enteredBranch) {
                unlockSwordRecord(currentLevel, currentRoute);
            } else {
                unlockedLevels.add(currentLevel);
            }
            playerStats.enhanceCount++;
            playSfx(hitEffectResult);
            
            if (hitEffectResult === 'GREAT') { playerStats.greatCount++; addLog(`[대성공] 엄청난 섬광! Lv.${currentLevel} 달성!`, 'c-s'); }
            else if (hitEffectResult === 'SUCCESS') { playerStats.successCount++; addLog(`[성공] 탕! Lv.${currentLevel} 달성!`, 'c-s'); }
            else if (hitEffectResult === 'MAINTAIN') { playerStats.maintainCount++; addLog(`[유지] 변화가 없습니다.`, 'c-m'); }
            else if (hitEffectResult === 'FAIL') { playerStats.failCount++; addLog(`[실패] 아차! 등급이 하락했습니다. Lv.${currentLevel}`, 'c-f'); }
            else if (hitEffectResult === 'DOWNGRADE') { addLog(`[파괴 완화] 파괴 대신 10단계 하락했습니다! Lv.${currentLevel}`, 'c-f'); recordDestroyAndCheckReward(); }
            else if (hitEffectResult === 'DESTROY') { addLog(`[파괴] 검이 산산조각 났습니다...`, 'c-d'); recordDestroyAndCheckReward(); }
            
            if (!isFever) {
                if (hitEffectResult === 'MAINTAIN') {
                    maintainStreak++;
                    addLog(`연속 유지: ${maintainStreak}/3`, 'c-m');
                    if (maintainStreak >= 3) {
                        isFever = true;
                        feverTime = 3000;
                        maintainStreak = 0;
                        addLog("🌈 피버 타임 발동! 3초간 골드 소모 없이 0.5초 광클 강화!", "c-s");
                        isAnimating = false;
                        btnEnhance.disabled = false;
                        updateProbUI();
                    }
                } else {
                    maintainStreak = 0;
                }

                if (hitEffectResult === 'FAIL') {
                    failStreak++;
                    if (failStreak >= 3) {
                        failStreak = 0;
                        freeEnhanceCount++;
                        addLog("🎁 3연속 실패 보너스! 다음 강화 1회가 무료로 적용됩니다!", "c-s");
                    } else {
                        addLog(`연속 실패: ${failStreak}/3`, 'c-f');
                    }
                } else {
                    failStreak = 0;
                }
            }
            
            syncItemAvailability();

            updateProbUI();
            updateTierLockUI();
            updateSwordShopUI();
            if (typeof updateDevPanelUI === 'function') updateDevPanelUI();
            if (enteredBranch) {
                openRouteSelectModal(currentLevel);
            }
            triggerAutoSave();
        }

        /* 검 SVG 데이터는 swords-data.js로 분리됨 */

        /** --- RENDERING --- */
        function drawSwordOnContext(ctx, level, cx, cy, scale = 1, isAnim = false, route = currentRoute) {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(scale, scale);
            ctx.translate(0, 30); 
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.lineWidth = 3;
            
            const palettes = [
                ['#8B4513', '#A0522D', '#CD853F'], ['#ecf0f1', '#bdc3c7', '#95a5a6'], ['#95a5a6', '#7f8c8d', '#bdc3c7'],
                ['#7f8c8d', '#34495e', '#2c3e50'], ['#f1c40f', '#f39c12', '#e67e22'], ['#bdc3c7', '#ecf0f1', '#95a5a6'],
                ['#34495e', '#2c3e50', '#7f8c8d'], ['#3498db', '#2980b9', '#85c1e9'], ['#e67e22', '#d35400', '#f39c12'],
                ['#27ae60', '#2ecc71', '#1e8449'], ['#e74c3c', '#c0392b', '#cd6155'], ['#00ced1', '#00ffff', '#48c9b0'],
                ['#ff69b4', '#ff1493', '#f5b7b1'], ['#f39c12', '#f1c40f', '#f5b041'], ['#f1c40f', '#fffacd', '#f9e79f'],
                ['#7f8c8d', '#95a5a6', '#b2babb'], ['#c0392b', '#e74c3c', '#922b21'], ['#8e44ad', '#9b59b6', '#7d3c98'],
                ['#2980b9', '#3498db', '#1f618d'], ['#8b008b', '#9932cc', '#6c3483'], ['#00008b', '#0000cd', '#154360'],
                ['#4b0082', '#8a2be2', '#5b2c6f'], ['#2ecc71', '#27ae60', '#1d8348'], ['#8b4513', '#a0522d', '#6e2c00'],
                ['#708090', '#778899', '#5d6d7e'], ['#32cd32', '#00ff00', '#239b56'], ['#f39c12', '#e67e22', '#d68910'],
                ['#ffd700', '#ff8c00', '#f1c40f'], ['#228b22', '#32cd32', '#196f3d'], ['#d2b48c', '#f5deb3', '#edbb99'],
                ['#87cefa', '#add8e6', '#a9cce3'], ['#ff4500', '#ff6347', '#e74c3c'], ['#ff00ff', '#da70d6', '#af7ac5'],
                ['#00ffff', '#e0ffff', '#aed6f1'], ['#a9a9a9', '#c0c0c0', '#7f8c8d'], ['#404040', '#696969', '#1a1a1a']  
            ];

            const p = level < palettes.length ? palettes[level] : [
                `hsl(${(level * 25) % 360}, 80%, 60%)`,
                `hsl(${((level + 5) * 25) % 360}, 80%, 50%)`,
                `hsl(${((level + 10) * 25) % 360}, 80%, 40%)`
            ];
            
            ctx.strokeStyle = typeof isFever !== 'undefined' && isFever ? `hsl(${(Date.now() / 2) % 360}, 100%, 50%)` : '#2c3e50'; 


            
            const j = () => 0; 
            let shapeCount = 0;
            const poly = (pts, forceColor) => {
                ctx.beginPath();
                pts.forEach((pt, i) => {
                    if(i===0) ctx.moveTo(j()+pt[0], j()+pt[1]);
                    else ctx.lineTo(j()+pt[0], j()+pt[1]);
                });
                ctx.closePath();
                ctx.fillStyle = forceColor || p[shapeCount % p.length]; 
                ctx.fill(); ctx.stroke();
                shapeCount++;
            };
            const circle = (x, y, r, forceColor) => {
                ctx.beginPath(); ctx.arc(j()+x, j()+y, r, 0, Math.PI*2);
                ctx.fillStyle = forceColor || p[shapeCount % p.length];
                ctx.fill(); ctx.stroke();
                shapeCount++;
            };
            const line = (x1, y1, x2, y2) => {
                ctx.beginPath(); ctx.moveTo(j()+x1, j()+y1); ctx.lineTo(j()+x2, j()+y2); ctx.stroke();
            };
            const drawHandle = (gW=40) => {
                ctx.beginPath(); 
                ctx.moveTo(j()-gW/2, j()-30); ctx.lineTo(j()+gW/2, j()-30); 
                ctx.lineTo(j()+gW/2, j()-22); ctx.lineTo(j()-gW/2, j()-22); 
                ctx.closePath(); ctx.fillStyle = '#f1c40f'; ctx.fill(); ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(j()-6, j()-22); ctx.lineTo(j()+6, j()-22);
                ctx.lineTo(j()+6, j()); ctx.lineTo(j()-6, j());
                ctx.closePath(); ctx.fillStyle = '#8B4513'; ctx.fill(); ctx.stroke();
                ctx.beginPath(); ctx.arc(j(), j(), 8, 0, Math.PI*2);
                ctx.fillStyle = '#e67e22'; ctx.fill(); ctx.stroke();
            };

            const designs = [
                () => { poly([[-4,0], [-2,-80], [2,-80], [4,0]], '#8B4513'); }, 
                () => { drawHandle(); poly([[-10,-30], [-10,-100], [0,-120], [10,-100], [10,-30]]); }, 
                () => { drawHandle(); poly([[-25,-30], [-20,-70], [0,-90], [20,-70], [25,-30]]); }, 
                () => { drawHandle(); poly([[-10,-30], [-30,-80], [0,-120], [-10,-80], [10,-30]]); }, 
                () => { drawHandle(); poly([[-10,-30], [-25,-60], [-5,-60], [-25,-100], [5,-100], [-5,-140], [25,-90], [5,-90], [25,-50], [10,-30]]); }, 
                () => { drawHandle(); poly([[-15,-30], [-15,-100], [-30,-100], [-15,-130], [0,-100], [-5,-100], [-5,-30]]); poly([[15,-30], [15,-100], [30,-100], [15,-130], [0,-100], [5,-100], [5,-30]]); }, 
                () => { drawHandle(); poly([[-10,-30], [-10,-120], [10,-120], [20,-110], [10,-100], [20,-90], [10,-80], [20,-70], [10,-60], [20,-50], [10,-40], [10,-30]]); }, 
                () => { drawHandle(50); poly([[-15,-30], [-15,-130], [15,-130], [15,-30]]); line(-15,-50, 5,-50); line(-15,-70, 5,-70); line(-15,-90, 5,-90); }, 
                () => { drawHandle(); poly([[-15,-30], [-15,-100], [15,-100], [15,-30]], '#f1c40f'); poly([[-15,-100], [0,-140], [15,-100]], '#f5deb3'); poly([[-5,-127], [0,-140], [5,-127]], '#333'); }, 
                () => { drawHandle(); poly([[-5,-30], [-5,-120], [5,-120], [5,-30]], '#654321'); poly([[-5,-60], [-25,-80], [-5,-75]], '#228B22'); poly([[5,-80], [25,-100], [5,-95]], '#228B22'); poly([[-5,-100], [-20,-110], [-5,-105]], '#228B22'); },
                () => { drawHandle(); poly([[-10,-30], [-20,-50], [-5,-70], [-25,-90], [-5,-110], [0,-140], [15,-100], [5,-80], [20,-60], [10,-30]]); }, 
                () => { drawHandle(); poly([[0,-30], [-20,-50], [0,-70], [20,-50]]); poly([[0,-70], [-20,-90], [0,-110], [20,-90]]); poly([[0,-110], [-20,-130], [0,-160], [20,-130]]); }, 
                () => { drawHandle(); poly([[-5,-30], [-5,-100], [5,-100], [5,-30]]); circle(-15,-115, 15); circle(15,-115, 15); poly([[-30,-115], [0,-150], [30,-115]]); }, 
                () => { drawHandle(); poly([[-5,-30], [-5,-100], [5,-100], [5,-30]], '#f1c40f'); poly([[0,-140], [-20,-100], [20,-100]], '#ffd700'); poly([[-25,-125], [25,-125], [0,-90]], '#ffd700'); }, 
                () => { drawHandle(); poly([[-10,-30], [-10,-80], [-40,-120], [-10,-150], [10,-120], [-15,-110], [10,-30]]); }, 
                () => { drawHandle(60); poly([[-25,-30], [-25,-140], [25,-140], [25,-30]]); line(-15,-30, -15,-140); line(15,-30, 15,-140); }, 
                () => { drawHandle(); poly([[-5,-30], [-5,-140], [5,-140], [5,-30]]); poly([[5,-100], [40,-140], [40,-80], [5,-120]]); }, 
                () => { drawHandle(); poly([[-5,-30], [-5,-150], [5,-150], [5,-30]]); poly([[-5,-140], [-60,-140], [-60,-120], [-5,-120]]); }, 
                () => { drawHandle(); poly([[-15,-30], [-15,-130], [-5,-140], [-5,-30]]); poly([[15,-30], [15,-130], [5,-140], [5,-30]]); line(-5,-80, 5,-80); }, 
                () => { drawHandle(50); poly([[-10,-60], [-10,-130], [0,-150], [10,-130], [10,-60]]); circle(0,-45, 15, '#fff'); circle(0,-45, 5, '#000'); }, 
                () => { drawHandle(); poly([[-5,-30], [-5,-140], [5,-140], [5,-30]]); poly([[-25,-60], [-25,-120], [-15,-120], [-15,-60]]); poly([[25,-60], [25,-120], [15,-120], [15,-60]]); }, 
                () => { poly([[-30,-30], [-40,-50], [-20,-40], [-30,-60], [-10,-40], [0,-30]]); poly([[30,-30], [40,-50], [20,-40], [30,-60], [10,-40], [0,-30]]); poly([[-10,-30], [-5,-130], [5,-130], [10,-30]]); circle(0,0,8); }, 
                () => { drawHandle(); poly([[-10,-30], [-30,-70], [0,-90], [-20,-130], [0,-150], [20,-130], [0,-90], [30,-70], [10,-30]]); }, 
                () => { drawHandle(); poly([[-5,-30], [-5,-130], [-30,-130], [-30,-100], [-20,-100], [-20,-120], [5,-120], [5,-30]]); }, 
                () => { drawHandle(); poly([[-5,-135], [0,-160], [5,-135]], p[2]); circle(0,-45, 15); circle(0,-70, 15); circle(0,-95, 15); circle(0,-120, 15); }, 
                () => { drawHandle(); poly([[-15,-30], [-25,-60], [-10,-70], [-30,-100], [0,-130], [30,-100], [10,-70], [25,-60], [15,-30]]); }, 
                () => { drawHandle(); poly([[-5,-30], [-5,-100], [-25,-100], [0,-140], [25,-100], [5,-100], [5,-30]]); }, 
                () => { drawHandle(); poly([[-5,-30], [-5,-140], [5,-140], [5,-30]]); poly([[5,-120], [25,-120], [25,-100], [15,-100], [15,-110], [5,-110]]); }, 
                () => { drawHandle(); poly([[-20,-30], [-20,-130], [0,-150], [20,-130], [20,-30]]); line(-20,-50, -30,-50); line(20,-70, 30,-70); line(-20,-90, -30,-90); line(20,-110, 30,-110); }, 
                () => { drawHandle(); poly([[-10,-30], [-10,-120], [0,-140], [10,-120], [10,-30]]); for(let i=0;i<5;i++) line(-10, -40-i*20, 10, -50-i*20); }, 
                () => { drawHandle(); poly([[-10,-30], [-10,-150], [10,-150], [10,-30]]); for(let i=0;i<4;i++){ poly([[-10, -50-i*20], [-40, -60-i*20], [-10, -70-i*20]]); poly([[10, -50-i*20], [40, -60-i*20], [10, -70-i*20]]); } }, 
                () => { drawHandle(); poly([[-10,-30], [-15,-100], [-30,-110], [-15,-120], [0,-150], [15,-120], [30,-110], [15,-100], [10,-30]]); circle(-5,-115, 3, '#f1c40f'); circle(5,-115, 3, '#f1c40f'); }, 
                () => { drawHandle(); poly([[-20,-30], [-40,-80], [0,-160], [40,-80], [20,-30]]); poly([[-10,-30], [-20,-70], [0,-120], [20,-70], [10,-30]]); }, 
                () => { drawHandle(); for(let i=0; i<8; i++){ poly([[0,-30], [(Math.random()-0.5)*80, -50-Math.random()*80], [0, -150]]); } }, 
                () => { drawHandle(); ctx.beginPath(); ctx.moveTo(0, -30); for(let i=0; i<40; i++){ ctx.lineTo(j() + Math.sin(i)*40, j() - 30 - i*3); } ctx.lineTo(0, -150); for(let i=39; i>=0; i--){ ctx.lineTo(j() + Math.sin(i)*40 + 10, j() - 30 - i*3); } ctx.closePath(); ctx.fillStyle = p[0]; ctx.fill(); ctx.stroke(); }, 
                () => { drawHandle(); ctx.beginPath(); ctx.moveTo(0, -30); for(let i=0; i<60; i++){ ctx.lineTo(j() + (Math.random()-0.5)*80, j() - 30 - Math.random()*150); } ctx.closePath(); ctx.fillStyle = p[1]; ctx.fill(); ctx.stroke(); }
            ];

            const useAnimeSvg = (route === 'anime' && level >= 11 && level <= 40 && ANIME_SVG_IMAGES[level]);
            const useClubSvg = (route === 'club' && level >= 11 && level <= 40 && CLUB_SVG_IMAGES[level]);
            const useClub2Svg = (route === 'club2' && level >= 11 && level <= 40 && CLUB2_SVG_IMAGES[level]);
            const useCustomSvg = (route === 'dongryul' && level >= 11 && level <= 40 && CUSTOM_SVG_IMAGES[level]);
            const svgImg = useAnimeSvg ? ANIME_SVG_IMAGES[level] : (useClubSvg ? CLUB_SVG_IMAGES[level] : (useClub2Svg ? CLUB2_SVG_IMAGES[level] : (useCustomSvg ? CUSTOM_SVG_IMAGES[level] : null)));
            if (svgImg) {
                const img = svgImg;
                const drawH = isAnim ? 275 : 182;
                const aspect = (img.naturalWidth && img.naturalHeight) ? (img.naturalWidth / img.naturalHeight) : (200 / 320);
                const drawW = drawH * aspect;
                const floatY = isAnim ? Math.sin(Date.now() / 450) * 5 : 0;
                if (img.complete && img.naturalWidth > 0) {
                    ctx.drawImage(img, -drawW / 2, -drawH + 6 + floatY, drawW, drawH);
                } else {
                    img.addEventListener('load', () => {
                        ctx.save();
                        ctx.translate(cx, cy);
                        ctx.scale(scale, scale);
                        ctx.translate(0, 30);
                        ctx.drawImage(img, -drawW / 2, -drawH + 6, drawW, drawH);
                        ctx.restore();
                    }, { once: true });
                }
            } else if (level < designs.length) designs[level]();
            else {
                drawHandle(50 + (level - 35));
                ctx.beginPath(); ctx.moveTo(0,-30);
                for(let i=0; i<60 + (level - 35)*3; i++){
                    ctx.lineTo(j() + (Math.random()-0.5)*120, j() - 30 - Math.random()*(160 + (level - 35)*2));
                }
                ctx.closePath(); ctx.fillStyle = p[0]; ctx.fill(); ctx.stroke();
            }

            ctx.restore();
        }

        function drawEvolutionAura(ctx, x, y, progress, isSuspensePhase = false, lvl = currentLevel) {
            ctx.save();
            ctx.translate(x, y);

            const isHighTier = lvl >= 20;
            const isTranscend = lvl >= 36;
            const pulse = 0.85 + 0.15 * Math.sin(Date.now() * (isSuspensePhase ? 0.032 : 0.025));

            // 1) 검 뒤쪽 방사형 진화 빛 오라
            const baseR = isSuspensePhase ? (95 + progress * 95) : (55 + progress * (isHighTier ? 72 : 52));
            const auraGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, baseR);
            if (isSuspensePhase && isTranscend) {
                auraGrad.addColorStop(0, `rgba(255, 255, 255, ${0.72 + progress * 0.25})`);
                auraGrad.addColorStop(0.45, `rgba(125, 211, 252, ${0.42 + progress * 0.35})`);
                auraGrad.addColorStop(0.8, `rgba(250, 204, 21, ${0.22 + progress * 0.28})`);
                auraGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
            } else if (isSuspensePhase || isHighTier) {
                auraGrad.addColorStop(0, `rgba(255, 255, 255, ${0.55 + progress * 0.4})`);
                auraGrad.addColorStop(0.5, `rgba(253, 224, 71, ${0.3 + progress * 0.38})`);
                auraGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
            } else {
                auraGrad.addColorStop(0, `rgba(255, 255, 255, ${0.42 + progress * 0.45})`);
                auraGrad.addColorStop(0.55, `rgba(147, 197, 253, ${0.22 + progress * 0.28})`);
                auraGrad.addColorStop(1, 'rgba(147, 197, 253, 0)');
            }
            ctx.fillStyle = auraGrad;
            ctx.beginPath();
            ctx.arc(0, 0, baseR * pulse, 0, Math.PI * 2);
            ctx.fill();

            // 2) 수렴하는 빛줄기 (진화 에너지 집중)
            const rayCount = isSuspensePhase ? 14 : (isHighTier ? 10 : 6);
            const tRot = Date.now() * (isSuspensePhase ? 0.0045 : 0.003);
            ctx.lineCap = 'round';
            for (let i = 0; i < rayCount; i++) {
                const ang = (Math.PI * 2 * i) / rayCount + tRot;
                const outerD = isSuspensePhase ? (150 - progress * 65) : (105 - progress * 55);
                const innerD = Math.max(12, outerD - (26 + progress * 24));
                ctx.strokeStyle = (isSuspensePhase && isTranscend && i % 2 === 0)
                    ? `rgba(125, 211, 252, ${0.35 + progress * 0.55})`
                    : `rgba(255, 255, 255, ${0.32 + progress * 0.6})`;
                ctx.lineWidth = isSuspensePhase ? (2 + progress * 2.5) : (1.6 + progress * 1.6);
                ctx.beginPath();
                ctx.moveTo(Math.cos(ang) * outerD, Math.sin(ang) * outerD);
                ctx.lineTo(Math.cos(ang) * innerD, Math.sin(ang) * innerD);
                ctx.stroke();
            }

            // 3) 30단계 이상 서스펜스 전용: 퍼져나가는 공명 링 + 상승하는 빛 입자
            if (isSuspensePhase) {
                const ringCycle = (Date.now() % 480) / 480;
                const ringR = 26 + ringCycle * 135;
                ctx.strokeStyle = isTranscend
                    ? `rgba(186, 230, 253, ${(1 - ringCycle) * (0.45 + progress * 0.5)})`
                    : `rgba(254, 240, 138, ${(1 - ringCycle) * (0.4 + progress * 0.5)})`;
                ctx.lineWidth = 3.5 - ringCycle * 2;
                ctx.beginPath();
                ctx.arc(0, 0, ringR, 0, Math.PI * 2);
                ctx.stroke();

                // 검 주위 상승 스파클
                const sparkCount = isTranscend ? 12 : 8;
                for (let i = 0; i < sparkCount; i++) {
                    const phase = ((Date.now() * 0.0018) + i / sparkCount) % 1;
                    const sx = Math.sin(i * 2.7 + phase * 4) * (44 + (1 - progress) * 28);
                    const sy = 70 - phase * 155;
                    const sr = (1 - Math.abs(phase - 0.5) * 2) * (3 + progress * 2.5);
                    if (sr > 0.4) {
                        ctx.fillStyle = (i % 2 === 0) ? '#ffffff' : (isTranscend ? '#7dd3fc' : '#fef08a');
                        ctx.beginPath();
                        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }

            ctx.restore();
        }

        function drawVectorSparkle(ctx, x, y, r, fill, stroke = '#1e293b') {
            ctx.save();
            ctx.translate(x, y);
            ctx.beginPath();
            ctx.moveTo(0, -r);
            ctx.quadraticCurveTo(r * 0.22, -r * 0.22, r, 0);
            ctx.quadraticCurveTo(r * 0.22, r * 0.22, 0, r);
            ctx.quadraticCurveTo(-r * 0.22, r * 0.22, -r, 0);
            ctx.quadraticCurveTo(-r * 0.22, -r * 0.22, 0, -r);
            ctx.closePath();
            ctx.fillStyle = fill;
            ctx.fill();
            if (stroke) {
                ctx.strokeStyle = stroke;
                ctx.lineWidth = 1.4;
                ctx.stroke();
            }
            ctx.restore();
        }

        function drawEffect(ctx, cx, cy, type) {
            const total = Math.max(hitEffectMaxTime || 350, 1);
            const p = Math.max(0, Math.min(1, 1 - (hitEffectTime / total)));
            const easeOut = 1 - Math.pow(1 - p, 3);
            const fade = Math.max(0, 1 - Math.pow(p, 1.8));

            ctx.save();
            ctx.translate(cx, cy);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            if (type === 'GREAT') {
                // 대성공: 황금 방사형 오라 + 이중 충격파 링 + 4각 벡터 별빛 버스트
                const aura = ctx.createRadialGradient(0, 0, 10, 0, 0, 130 * easeOut + 30);
                aura.addColorStop(0, `rgba(254, 240, 138, ${0.65 * fade})`);
                aura.addColorStop(0.55, `rgba(245, 158, 11, ${0.32 * fade})`);
                aura.addColorStop(1, 'rgba(245, 158, 11, 0)');
                ctx.fillStyle = aura;
                ctx.beginPath();
                ctx.arc(0, 0, 130 * easeOut + 30, 0, Math.PI * 2);
                ctx.fill();

                // 이중 충격파 링
                ctx.strokeStyle = `rgba(250, 204, 21, ${0.95 * fade})`;
                ctx.lineWidth = 6 * fade + 1;
                ctx.beginPath();
                ctx.arc(0, 0, 24 + easeOut * 118, 0, Math.PI * 2);
                ctx.stroke();

                ctx.strokeStyle = `rgba(56, 189, 248, ${0.85 * fade})`;
                ctx.lineWidth = 3 * fade + 1;
                ctx.beginPath();
                ctx.arc(0, 0, 12 + easeOut * 88, 0, Math.PI * 2);
                ctx.stroke();

                // 8개 4각 별빛 스파클
                for (let i = 0; i < 8; i++) {
                    const ang = (Math.PI * 2 * i) / 8 + p * 0.45;
                    const dist = 26 + easeOut * (i % 2 === 0 ? 116 : 86);
                    const sz = (i % 2 === 0 ? 16 : 11) * (0.45 + 0.55 * fade);
                    const fill = i % 2 === 0 ? '#fef08a' : '#ffffff';
                    ctx.save();
                    ctx.globalAlpha = fade;
                    drawVectorSparkle(ctx, Math.cos(ang) * dist, Math.sin(ang) * dist, sz, fill, '#b45309');
                    ctx.restore();
                }
            } else if (type === 'SUCCESS') {
                // 성공: 청록/하늘빛 오라 + 깔끔한 확장 링 + 상승 벡터 별빛
                const aura = ctx.createRadialGradient(0, 0, 8, 0, 0, 95 * easeOut + 24);
                aura.addColorStop(0, `rgba(224, 242, 254, ${0.58 * fade})`);
                aura.addColorStop(0.55, `rgba(56, 189, 248, ${0.28 * fade})`);
                aura.addColorStop(1, 'rgba(56, 189, 248, 0)');
                ctx.fillStyle = aura;
                ctx.beginPath();
                ctx.arc(0, 0, 95 * easeOut + 24, 0, Math.PI * 2);
                ctx.fill();

                ctx.strokeStyle = `rgba(56, 189, 248, ${0.9 * fade})`;
                ctx.lineWidth = 4.5 * fade + 1;
                ctx.beginPath();
                ctx.arc(0, 0, 20 + easeOut * 92, 0, Math.PI * 2);
                ctx.stroke();

                for (let i = 0; i < 6; i++) {
                    const ang = (Math.PI * 2 * i) / 6 - Math.PI / 6;
                    const dist = 24 + easeOut * (i % 2 === 0 ? 88 : 66);
                    const sz = (i % 2 === 0 ? 13 : 9.5) * (0.4 + 0.6 * fade);
                    const fill = i % 2 === 0 ? '#bae6fd' : '#a7f3d0';
                    ctx.save();
                    ctx.globalAlpha = fade;
                    drawVectorSparkle(ctx, Math.cos(ang) * dist, Math.sin(ang) * dist - easeOut * 14, sz, fill, '#0369a1');
                    ctx.restore();
                }
            } else if (type === 'MAINTAIN') {
                // 유지: 차분한 은빛 방패 링 + 잔잔한 다이아몬드 입자
                ctx.strokeStyle = `rgba(148, 163, 184, ${0.8 * fade})`;
                ctx.lineWidth = 3.5;
                ctx.setLineDash([10, 6]);
                ctx.beginPath();
                ctx.arc(0, 0, 42 + easeOut * 34, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);

                for (let i = 0; i < 4; i++) {
                    const ang = (Math.PI / 2) * i + Math.PI / 4 + p * 0.25;
                    const dist = 48 + easeOut * 28;
                    const r = 6.5 * fade;
                    ctx.save();
                    ctx.translate(Math.cos(ang) * dist, Math.sin(ang) * dist);
                    ctx.rotate(Math.PI / 4);
                    ctx.fillStyle = `rgba(226, 232, 240, ${0.9 * fade})`;
                    ctx.strokeStyle = `rgba(71, 85, 105, ${0.85 * fade})`;
                    ctx.lineWidth = 1.5;
                    ctx.fillRect(-r, -r, r * 2, r * 2);
                    ctx.strokeRect(-r, -r, r * 2, r * 2);
                    ctx.restore();
                }
            } else if (type === 'FAIL' || type === 'DOWNGRADE') {
                // 실패 / 파괴 완화: 만화풍 벡터 연기 구름 + 아래로 떨어지는 호박빛/회색 파편
                const puffs = [
                    { bx: -34, by: 10, r: 22 },
                    { bx: 34, by: 6, r: 24 },
                    { bx: -14, by: -18, r: 20 },
                    { bx: 16, by: -14, r: 18 },
                    { bx: 0, by: 16, r: 26 }
                ];
                puffs.forEach((pf, idx) => {
                    const dx = pf.bx * (0.7 + easeOut * 0.8);
                    const dy = pf.by - easeOut * (18 + (idx % 3) * 8);
                    const pr = pf.r * (0.75 + easeOut * 0.45);
                    ctx.save();
                    ctx.globalAlpha = fade * 0.85;
                    ctx.fillStyle = idx % 2 === 0 ? '#cbd5e1' : '#94a3b8';
                    ctx.strokeStyle = '#475569';
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.arc(dx, dy, pr, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                    ctx.restore();
                });

                // 아래로 떨어지는 하락 마름모 조각
                for (let i = 0; i < 5; i++) {
                    const sx = (i - 2) * 26;
                    const sy = -10 + easeOut * (65 + (i % 2) * 22);
                    const sz = 6.5 * (0.5 + 0.5 * fade);
                    ctx.save();
                    ctx.translate(sx, sy);
                    ctx.globalAlpha = fade;
                    ctx.fillStyle = type === 'DOWNGRADE' ? '#fb923c' : '#f59e0b';
                    ctx.strokeStyle = '#78350f';
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.moveTo(0, -sz * 1.2);
                    ctx.lineTo(sz * 0.85, 0);
                    ctx.lineTo(0, sz * 1.4);
                    ctx.lineTo(-sz * 0.85, 0);
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();
                    ctx.restore();
                }
            } else if (type === 'DESTROY') {
                // 파괴: 붉은 충격파 + 흩어지는 다각형 금속 파편 + 암적색 연기
                const aura = ctx.createRadialGradient(0, 0, 8, 0, 0, 125 * easeOut + 20);
                aura.addColorStop(0, `rgba(248, 113, 113, ${0.6 * fade})`);
                aura.addColorStop(0.6, `rgba(185, 28, 28, ${0.28 * fade})`);
                aura.addColorStop(1, 'rgba(185, 28, 28, 0)');
                ctx.fillStyle = aura;
                ctx.beginPath();
                ctx.arc(0, 0, 125 * easeOut + 20, 0, Math.PI * 2);
                ctx.fill();

                ctx.strokeStyle = `rgba(220, 38, 38, ${0.95 * fade})`;
                ctx.lineWidth = 5 * fade + 1;
                ctx.beginPath();
                ctx.arc(0, 0, 18 + easeOut * 112, 0, Math.PI * 2);
                ctx.stroke();

                // 10개의 날카로운 검 파편
                const shardColors = ['#f8fafc', '#94a3b8', '#ef4444', '#475569', '#fca5a5'];
                for (let i = 0; i < 10; i++) {
                    const ang = (Math.PI * 2 * i) / 10 + 0.18;
                    const dist = 16 + easeOut * (82 + (i % 3) * 28);
                    const gx = Math.cos(ang) * dist;
                    const gy = Math.sin(ang) * dist + p * p * 38;
                    const sz = (i % 2 === 0 ? 13 : 9.5) * (0.55 + 0.45 * fade);
                    ctx.save();
                    ctx.translate(gx, gy);
                    ctx.rotate(ang + p * (i % 2 === 0 ? 3.2 : -2.8));
                    ctx.globalAlpha = fade;
                    ctx.fillStyle = shardColors[i % shardColors.length];
                    ctx.strokeStyle = '#0f172a';
                    ctx.lineWidth = 1.8;
                    ctx.beginPath();
                    ctx.moveTo(0, -sz);
                    ctx.lineTo(sz * 0.65, sz * 0.35);
                    ctx.lineTo(-sz * 0.55, sz * 0.75);
                    ctx.closePath();
                    ctx.fill();
                    ctx.stroke();
                    ctx.restore();
                }
            } else if (type === 'RESCUE_HELPER' || type === 'RESCUE_SUCCESS') {
                // 파괴 방어 성공: 청백 & 황금 이중 방벽 링 + 별빛
                ctx.strokeStyle = `rgba(34, 211, 238, ${0.92 * fade})`;
                ctx.lineWidth = 5 * fade + 1;
                ctx.beginPath();
                ctx.arc(0, 10, 28 + easeOut * 96, 0, Math.PI * 2);
                ctx.stroke();

                ctx.strokeStyle = `rgba(250, 204, 21, ${0.88 * fade})`;
                ctx.lineWidth = 3 * fade + 1;
                ctx.beginPath();
                ctx.arc(0, 10, 16 + easeOut * 72, 0, Math.PI * 2);
                ctx.stroke();

                for (let i = 0; i < 8; i++) {
                    const ang = (Math.PI * 2 * i) / 8 + p * 0.35;
                    const dist = 30 + easeOut * 88;
                    ctx.save();
                    ctx.globalAlpha = fade;
                    drawVectorSparkle(ctx, Math.cos(ang) * dist, 10 + Math.sin(ang) * dist, 12 * fade + 3, i % 2 === 0 ? '#fef08a' : '#a5f3fc', '#0e7490');
                    ctx.restore();
                }
            }
            ctx.restore();
        }

        function drawActiveItemsOnCanvas(ctx) {
            const activeLabels = [];
            if (activeItems.success) activeLabels.push({ text: '성공 증가 물약', bg: '#e8f8f5', border: '#27ae60', color: '#1e8449' });
            if (activeItems.fail) activeLabels.push({ text: '실패 감소 물약', bg: '#ebf5fb', border: '#2980b9', color: '#1f618d' });
            if (activeItems.protect) activeLabels.push({ text: '장비 파괴 보호권', bg: '#f5eef8', border: '#8e44ad', color: '#6c3483' });
            if (activeItems.downgrade) activeLabels.push({ text: '파괴 완화권', bg: '#fef5e7', border: '#e67e22', color: '#b9770e' });
            if (!isFever && offeredInvIdx !== null && inventory[offeredInvIdx] !== null) {
                const lvl = getInvLevel(inventory[offeredInvIdx]);
                const bonus = (lvl / 4).toFixed(1);
                activeLabels.push({
                    text: `🔥 검 희생 적용 (Lv.${lvl}, +${bonus}%)`,
                    bg: '#fdedec',
                    border: '#c0392b',
                    color: '#922b21'
                });
            }

            if (activeLabels.length === 0) return;

            ctx.save();
            ctx.font = "bold 13px 'Noto Sans KR', sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            const padX = 10;
            const badgeH = 26;
            const gap = 8;
            const rowGap = 6;
            const maxRowW = canvas.width - 24;

            const measured = activeLabels.map(item => ({
                ...item,
                w: ctx.measureText(item.text).width + padX * 2
            }));

            // 캔버스 너비를 넘지 않도록 자동 줄바꿈
            const rows = [];
            let curRow = [];
            let curRowW = 0;
            measured.forEach(m => {
                const nextW = curRow.length === 0 ? m.w : curRowW + gap + m.w;
                if (curRow.length > 0 && nextW > maxRowW) {
                    rows.push({ items: curRow, totalW: curRowW });
                    curRow = [m];
                    curRowW = m.w;
                } else {
                    curRow.push(m);
                    curRowW = nextW;
                }
            });
            if (curRow.length > 0) rows.push({ items: curRow, totalW: curRowW });

            const bottomY = canvas.height - 22;
            rows.forEach((row, rIdx) => {
                const rowFromBottom = (rows.length - 1) - rIdx;
                const y = bottomY - rowFromBottom * (badgeH + rowGap);
                let curX = (canvas.width - row.totalW) / 2;

                row.items.forEach(m => {
                    const bx = curX;
                    const by = y - badgeH / 2;
                    const r = 12;

                    ctx.beginPath();
                    ctx.moveTo(bx + r, by);
                    ctx.lineTo(bx + m.w - r, by);
                    ctx.quadraticCurveTo(bx + m.w, by, bx + m.w, by + r);
                    ctx.lineTo(bx + m.w, by + badgeH - r);
                    ctx.quadraticCurveTo(bx + m.w, by + badgeH, bx + m.w - r, by + badgeH);
                    ctx.lineTo(bx + r, by + badgeH);
                    ctx.quadraticCurveTo(bx, by + badgeH, bx, by + badgeH - r);
                    ctx.lineTo(bx, by + r);
                    ctx.quadraticCurveTo(bx, by, bx + r, by);
                    ctx.closePath();

                    ctx.fillStyle = m.bg;
                    ctx.fill();
                    ctx.lineWidth = 2;
                    ctx.strokeStyle = m.border;
                    ctx.stroke();

                    ctx.fillStyle = m.color;
                    ctx.fillText(m.text, bx + m.w / 2, y + 0.5);
                    curX += m.w + gap;
                });
            });

            ctx.restore();
        }

        /** --- SWORD SWING INTERACTION (CANVAS CLICK) --- */
        const SWING_THEMES = {
            11: { trailColors: ['#38bdf8', '#e2e8f0', '#64748b'], particleType: 'suit', soundType: 'sharp', soundPitch: 700 },
            12: { trailColors: ['#ef4444', '#f87171', '#e2e8f0'], particleType: 'suit', soundType: 'sharp', soundPitch: 720 },
            13: { trailColors: ['#f472b6', '#fbcfe8', '#ffffff'], particleType: 'unicorn', soundType: 'chime', soundPitch: 740 },
            14: { trailColors: ['#8b5cf6', '#22d3ee', '#e879f9'], particleType: 'ai', soundType: 'laser', soundPitch: 660 },
            15: { trailColors: ['#f472b6', '#be185d', '#fbcfe8'], particleType: 'unicorn', soundType: 'sharp', soundPitch: 760 },
            16: { trailColors: ['#14b8a6', '#cbd5e1', '#0f766e'], particleType: 'kraken', soundType: 'wet', soundPitch: 260 },
            17: { trailColors: ['#94a3b8', '#cbd5e1', '#b45309'], particleType: 'muscle', soundType: 'heavy', soundPitch: 190 },
            18: { trailColors: ['#93c5fd', '#d97706', '#78350f'], particleType: 'muscle', soundType: 'heavy', soundPitch: 170 },
            19: { trailColors: ['#92400e', '#84cc16', '#713f12'], particleType: 'poop', soundType: 'squish', soundPitch: 195 },
            20: { trailColors: ['#facc15', '#fef08a', '#fb7185'], particleType: 'banana', soundType: 'pop', soundPitch: 800 },
            21: { trailColors: ['#fbbf24', '#f59e0b', '#38bdf8'], particleType: 'unicorn', soundType: 'chime', soundPitch: 520 },
            22: { trailColors: ['#e2e8f0', '#ffffff', '#64748b'], particleType: 'suit', soundType: 'sharp', soundPitch: 620 },
            23: { trailColors: ['#ef4444', '#facc15', '#94a3b8'], particleType: 'drill', soundType: 'laser', soundPitch: 580 },
            24: { trailColors: ['#06b6d4', '#38bdf8', '#e0f2fe'], particleType: 'ai', soundType: 'laser', soundPitch: 700 },
            25: { trailColors: ['#ef4444', '#f97316', '#fde047'], particleType: 'muscle', soundType: 'heavy', soundPitch: 155 },
            26: { trailColors: ['#ef4444', '#e2e8f0', '#991b1b'], particleType: 'suit', soundType: 'sharp', soundPitch: 720 },
            27: { trailColors: ['#4AEDD9', '#c084fc', '#2CBAA8'], particleType: 'ai', soundType: 'sharp', soundPitch: 680 },
            28: { trailColors: ['#4c1d95', '#22d3ee', '#7e22ce'], particleType: 'kraken', soundType: 'wet', soundPitch: 290 },
            29: { trailColors: ['#facc15', '#ef4444', '#fef08a'], particleType: 'drill', soundType: 'drill', soundPitch: 230 },
            30: { trailColors: ['#f472b6', '#facc15', '#38bdf8', '#a78bfa'], particleType: 'unicorn', soundType: 'chime', soundPitch: 760 },
            31: { trailColors: ['#22d3ee', '#bae6fd', '#38bdf8'], particleType: 'eternity', soundType: 'sharp', soundPitch: 640 },
            32: { trailColors: ['#a855f7', '#e879f9', '#6366f1'], particleType: 'eternity', soundType: 'mystic', soundPitch: 460 },
            33: { trailColors: ['#818cf8', '#22d3ee', '#c084fc'], particleType: 'eternity', soundType: 'mystic', soundPitch: 440 },
            34: { trailColors: ['#38bdf8', '#f59e0b', '#a855f7'], particleType: 'chronos', soundType: 'chronos', soundPitch: 340 },
            35: { trailColors: ['#22d3ee', '#e879f9', '#a855f7'], particleType: 'ai', soundType: 'laser', soundPitch: 640 },
            36: { trailColors: ['#fef08a', '#ffffff', '#38bdf8'], particleType: 'unicorn', soundType: 'chime', soundPitch: 780 },
            37: { trailColors: ['#dc2626', '#9333ea', '#fb7185'], particleType: 'muscle', soundType: 'heavy', soundPitch: 210 },
            38: { trailColors: ['#f59e0b', '#6366f1', '#fef08a'], particleType: 'chronos', soundType: 'chronos', soundPitch: 420 },
            39: { trailColors: ['#fef08a', '#38bdf8', '#c084fc', '#f472b6'], particleType: 'unicorn', soundType: 'mystic', soundPitch: 660 },
            40: { trailColors: ['#fbbf24', '#22d3ee', '#fef08a'], particleType: 'eternity', soundType: 'chime', soundPitch: 740 }
        };

        const ANIME_SWING_THEMES = {
            11: { trailColors: ['#cbd5e1', '#94a3b8', '#ef4444'], particleType: 'suit', soundType: 'sharp', soundPitch: 780 },
            12: { trailColors: ['#22d3ee', '#0284c7', '#ecfeff'], particleType: 'ai', soundType: 'sharp', soundPitch: 750 },
            13: { trailColors: ['#94a3b8', '#cbd5e1', '#475569'], particleType: 'muscle', soundType: 'heavy', soundPitch: 340 },
            14: { trailColors: ['#2dd4bf', '#5eead4', '#ccfbf1'], particleType: 'suit', soundType: 'sharp', soundPitch: 670 },
            15: { trailColors: ['#38bdf8', '#dc2626', '#e2e8f0'], particleType: 'ai', soundType: 'laser', soundPitch: 720 },
            16: { trailColors: ['#f472b6', '#fbcfe8', '#ffffff'], particleType: 'unicorn', soundType: 'chime', soundPitch: 710 },
            17: { trailColors: ['#10b981', '#fde047', '#ecfdf5'], particleType: 'suit', soundType: 'sharp', soundPitch: 690 },
            18: { trailColors: ['#e2e8f0', '#94a3b8', '#ef4444'], particleType: 'suit', soundType: 'sharp', soundPitch: 680 },
            19: { trailColors: ['#d97706', '#f59e0b', '#fef08a'], particleType: 'muscle', soundType: 'heavy', soundPitch: 240 },
            20: { trailColors: ['#38bdf8', '#1d4ed8', '#bae6fd'], particleType: 'kraken', soundType: 'wet', soundPitch: 420 },
            21: { trailColors: ['#facc15', '#fef08a', '#f59e0b'], particleType: 'ai', soundType: 'laser', soundPitch: 860 },
            22: { trailColors: ['#ffffff', '#e2e8f0', '#38bdf8'], particleType: 'suit', soundType: 'sharp', soundPitch: 700 },
            23: { trailColors: ['#1e293b', '#94a3b8', '#38bdf8'], particleType: 'muscle', soundType: 'heavy', soundPitch: 210 },
            24: { trailColors: ['#18181b', '#e2e8f0', '#38bdf8'], particleType: 'suit', soundType: 'sharp', soundPitch: 650 },
            25: { trailColors: ['#facc15', '#f8fafc', '#dc2626'], particleType: 'eternity', soundType: 'heavy', soundPitch: 280 },
            26: { trailColors: ['#09090b', '#dc2626', '#f8fafc'], particleType: 'ai', soundType: 'sharp', soundPitch: 760 },
            27: { trailColors: ['#22c55e', '#09090b', '#facc15'], particleType: 'eternity', soundType: 'heavy', soundPitch: 260 },
            28: { trailColors: ['#1e3a8a', '#38bdf8', '#e2e8f0'], particleType: 'kraken', soundType: 'wet', soundPitch: 250 },
            29: { trailColors: ['#22c55e', '#a855f7', '#f97316'], particleType: 'ai', soundType: 'laser', soundPitch: 780 },
            30: { trailColors: ['#ea580c', '#dc2626', '#facc15'], particleType: 'drill', soundType: 'drill', soundPitch: 220 },
            31: { trailColors: ['#67e8f9', '#eab308', '#ecfeff'], particleType: 'suit', soundType: 'sharp', soundPitch: 720 },
            32: { trailColors: ['#334155', '#94a3b8', '#dc2626'], particleType: 'muscle', soundType: 'heavy', soundPitch: 140 },
            33: { trailColors: ['#fef08a', '#facc15', '#38bdf8'], particleType: 'unicorn', soundType: 'chime', soundPitch: 680 },
            34: { trailColors: ['#ef4444', '#facc15', '#fef08a'], particleType: 'muscle', soundType: 'heavy', soundPitch: 320 },
            35: { trailColors: ['#ef4444', '#f97316', '#fef08a'], particleType: 'eternity', soundType: 'laser', soundPitch: 620 },
            36: { trailColors: ['#dc2626', '#991b1b', '#fca5a5'], particleType: 'ai', soundType: 'mystic', soundPitch: 440 },
            37: { trailColors: ['#f43f5e', '#fde047', '#ffffff'], particleType: 'unicorn', soundType: 'chime', soundPitch: 660 },
            38: { trailColors: ['#ef4444', '#eab308', '#18181b'], particleType: 'chronos', soundType: 'chronos', soundPitch: 360 },
            39: { trailColors: ['#22d3ee', '#14b8a6', '#dc2626', '#facc15'], particleType: 'drill', soundType: 'drill', soundPitch: 260 },
            40: { trailColors: ['#a855f7', '#ef4444', '#c084fc', '#18181b'], particleType: 'ai', soundType: 'sharp', soundPitch: 760 }
        };

        const CLUB_SWING_THEMES = {};

        function getSwingTheme(lvl, route = currentRoute) {
            if (route === 'dongryul' && SWING_THEMES[lvl]) return SWING_THEMES[lvl];
            if (route === 'anime' && ANIME_SWING_THEMES[lvl]) return ANIME_SWING_THEMES[lvl];
            if (route === 'club' && CLUB_SWING_THEMES[lvl]) return CLUB_SWING_THEMES[lvl];
            if (lvl >= 36) return { trailColors: ['#a855f7', '#38bdf8', '#facc15'], particleType: 'eternity', soundType: 'chronos', soundPitch: 480 };
            if (lvl >= 31) return { trailColors: ['#ef4444', '#f97316', '#fde047'], particleType: 'drill', soundType: 'sharp', soundPitch: 560 };
            if (lvl >= 11) return { trailColors: ['#38bdf8', '#e2e8f0', '#818cf8'], particleType: 'eternity', soundType: 'sharp', soundPitch: 520 };
            return { trailColors: ['#94a3b8', '#f8fafc', '#f59e0b'], particleType: 'suit', soundType: 'sharp', soundPitch: 480 };
        }

        let swingActive = false;
        let swingElapsed = 0;
        const SWING_DURATION = 420;
        const SWING_COOLDOWN_MS = 110;
        const MAX_SWING_ARCS = 3;
        let lastSwingTime = 0;
        let swingDir = 1;
        let swingShakeTime = 0;
        let cachedSwingNoiseBuffer = null;
        const swingSlashArcs = [];

        function playSwingSfx(theme) {
            if (!soundEnabled) return;
            const ctxAudio = getAudioCtx();
            if (!ctxAudio) return;
            try {
                const now = ctxAudio.currentTime;
                const pitch = theme.soundPitch || 500;

                if (!cachedSwingNoiseBuffer || cachedSwingNoiseBuffer.sampleRate !== ctxAudio.sampleRate) {
                    const bufferSize = Math.floor(ctxAudio.sampleRate * 0.16);
                    cachedSwingNoiseBuffer = ctxAudio.createBuffer(1, bufferSize, ctxAudio.sampleRate);
                    const data = cachedSwingNoiseBuffer.getChannelData(0);
                    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
                }

                const noise = ctxAudio.createBufferSource();
                noise.buffer = cachedSwingNoiseBuffer;
                const filter = ctxAudio.createBiquadFilter();
                filter.type = 'bandpass';
                filter.frequency.setValueAtTime(pitch * 2.2, now);
                filter.frequency.exponentialRampToValueAtTime(Math.max(100, pitch * 0.4), now + 0.15);
                filter.Q.value = theme.soundType === 'sharp' ? 3.2 : 1.5;

                const nGain = ctxAudio.createGain();
                nGain.gain.setValueAtTime(0.001, now);
                nGain.gain.linearRampToValueAtTime(0.16, now + 0.025);
                nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

                noise.connect(filter);
                filter.connect(nGain);
                nGain.connect(ctxAudio.destination);
                noise.start(now);

                const osc = ctxAudio.createOscillator();
                const oGain = ctxAudio.createGain();
                if (theme.soundType === 'drill') {
                    osc.type = 'sawtooth';
                    osc.frequency.setValueAtTime(140, now);
                    osc.frequency.linearRampToValueAtTime(320, now + 0.18);
                } else if (theme.soundType === 'squish') {
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(320, now);
                    osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
                } else if (theme.soundType === 'laser') {
                    osc.type = 'sawtooth';
                    osc.frequency.setValueAtTime(1180, now);
                    osc.frequency.exponentialRampToValueAtTime(240, now + 0.16);
                } else if (theme.soundType === 'heavy') {
                    osc.type = 'triangle';
                    osc.frequency.setValueAtTime(160, now);
                    osc.frequency.exponentialRampToValueAtTime(48, now + 0.19);
                } else if (theme.soundType === 'chime' || theme.soundType === 'pop') {
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(pitch, now);
                    osc.frequency.exponentialRampToValueAtTime(pitch * 1.45, now + 0.14);
                } else if (theme.soundType === 'chronos') {
                    osc.type = 'triangle';
                    osc.frequency.setValueAtTime(520, now);
                    osc.frequency.exponentialRampToValueAtTime(180, now + 0.22);
                } else {
                    osc.type = 'triangle';
                    osc.frequency.setValueAtTime(pitch * 1.2, now);
                    osc.frequency.exponentialRampToValueAtTime(pitch * 0.55, now + 0.15);
                }

                oGain.gain.setValueAtTime(0.001, now);
                oGain.gain.linearRampToValueAtTime(0.11, now + 0.02);
                oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

                osc.connect(oGain);
                oGain.connect(ctxAudio.destination);
                osc.start(now);
                osc.stop(now + 0.21);
            } catch (e) {}
        }

        function triggerCanvasSwing(clickX, clickY) {
            if (isAnimating || getLockedGate(currentLevel)) return;
            const now = performance.now();
            if (now - lastSwingTime < SWING_COOLDOWN_MS) return;
            lastSwingTime = now;

            const theme = getSwingTheme(currentLevel);
            const dir = swingDir;
            swingDir *= -1;
            swingActive = true;
            swingElapsed = 0;
            swingShakeTime = 160;

            if (swingSlashArcs.length >= MAX_SWING_ARCS) {
                swingSlashArcs.shift();
            }
            swingSlashArcs.push({
                x: canvas.width * 0.5,
                y: canvas.height * 0.54,
                radius: 130,
                startAngle: dir > 0 ? -Math.PI * 0.82 : Math.PI * 0.18,
                endAngle: dir > 0 ? Math.PI * 0.28 : -Math.PI * 0.88,
                dir,
                life: 1.0,
                decay: 0.06,
                type: theme.particleType,
                colors: theme.trailColors
            });

            playSwingSfx(theme);
        }

        function getSwingTransform() {
            if (!swingActive) return { tx: 0, ty: 0, rot: 0, sc: 1 };
            const t = Math.min(1, swingElapsed / SWING_DURATION);
            const d = -swingDir; // 이번 스윙의 방향 (이미 반전되었으므로 부호 복원)
            const lerp = (a, b, k) => a + (b - a) * k;
            let tx = 0, ty = 0, deg = 0, sc = 1;
            if (t < 0.18) {
                const k = t / 0.18;
                tx = lerp(0, -28 * d, k);
                ty = lerp(0, -18, k);
                deg = lerp(0, -52 * d, k);
                sc = lerp(1, 1.04, k);
            } else if (t < 0.44) {
                const k = (t - 0.18) / 0.26;
                tx = lerp(-28 * d, 40 * d, k);
                ty = lerp(-18, 22, k);
                deg = lerp(-52 * d, 74 * d, k);
                sc = lerp(1.04, 1.12, k);
            } else if (t < 0.68) {
                const k = (t - 0.44) / 0.24;
                tx = lerp(40 * d, 14 * d, k);
                ty = lerp(22, 8, k);
                deg = lerp(74 * d, 42 * d, k);
                sc = lerp(1.12, 1.02, k);
            } else {
                const k = (t - 0.68) / 0.32;
                tx = lerp(14 * d, 0, k);
                ty = lerp(8, 0, k);
                deg = lerp(42 * d, 0, k);
                sc = lerp(1.02, 1, k);
            }
            return { tx, ty, rot: (deg * Math.PI) / 180, sc };
        }

        function updateAndDrawSwingFX(ctx, dt) {
            if (swingActive) {
                swingElapsed += dt;
                if (swingElapsed >= SWING_DURATION) {
                    swingActive = false;
                    swingElapsed = 0;
                }
            }
            if (swingShakeTime > 0) {
                swingShakeTime = Math.max(0, swingShakeTime - dt);
            }

            // 1) 검기 아크
            for (let i = swingSlashArcs.length - 1; i >= 0; i--) {
                const arc = swingSlashArcs[i];
                ctx.save();
                ctx.translate(arc.x, arc.y);
                ctx.globalAlpha = Math.max(0, arc.life);

                if (arc.type === 'unicorn') {
                    arc.colors.forEach((col, idx) => {
                        ctx.beginPath();
                        ctx.arc(0, 0, arc.radius + idx * 7 - 10, arc.startAngle, arc.endAngle, arc.dir < 0);
                        ctx.strokeStyle = col;
                        ctx.lineWidth = 7 * arc.life;
                        ctx.lineCap = 'round';
                        ctx.stroke();
                    });
                } else if (arc.type === 'suit') {
                    [-9, 0, 9].forEach((offset, idx) => {
                        ctx.beginPath();
                        ctx.arc(0, 0, arc.radius + offset, arc.startAngle, arc.endAngle, arc.dir < 0);
                        ctx.strokeStyle = idx === 1 ? '#ffffff' : arc.colors[0];
                        ctx.lineWidth = (idx === 1 ? 6 : 2.5) * arc.life;
                        ctx.lineCap = 'round';
                        ctx.stroke();
                    });
                } else if (arc.type === 'muscle') {
                    ctx.beginPath();
                    ctx.arc(0, 0, arc.radius * 0.85, 0, Math.PI * 2);
                    ctx.strokeStyle = arc.colors[0];
                    ctx.lineWidth = 12 * arc.life;
                    ctx.stroke();
                } else {
                    ctx.beginPath();
                    ctx.arc(0, 0, arc.radius, arc.startAngle, arc.endAngle, arc.dir < 0);
                    ctx.strokeStyle = arc.colors[0];
                    ctx.lineWidth = (arc.type === 'ai' ? 11 : 18) * arc.life;
                    ctx.lineCap = 'round';
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.arc(0, 0, arc.radius + 3, arc.startAngle, arc.endAngle, arc.dir < 0);
                    ctx.strokeStyle = arc.colors[1] || '#ffffff';
                    ctx.lineWidth = 5 * arc.life;
                    ctx.lineCap = 'round';
                    ctx.stroke();
                }

                ctx.restore();
                arc.radius += arc.type === 'muscle' ? 3.8 : 2.2;
                arc.life -= arc.decay;
                if (arc.life <= 0) swingSlashArcs.splice(i, 1);
            }

        }

        canvas.addEventListener('pointerdown', (e) => {
            const rect = canvas.getBoundingClientRect();
            const scaleX = canvas.width / rect.width;
            const scaleY = canvas.height / rect.height;
            const x = (e.clientX - rect.left) * scaleX;
            const y = (e.clientY - rect.top) * scaleY;
            triggerCanvasSwing(x, y);
        });

        /** --- 무대 HUD (레벨 배지 · 검 이름 · 루트 · 진행도) : HTML 로 표시 --- */
        let _stageHudKey = '';
        function updateStageHud() {
            const routeKey = (currentLevel >= 11 && currentLevel <= 40) ? currentRoute : '';
            const key = `${currentLevel}|${routeKey}`;
            if (key === _stageHudKey) return;
            _stageHudKey = key;
            const numEl = document.getElementById('stage-level-num');
            const nameEl = document.getElementById('stage-sword-name');
            const tagEl = document.getElementById('stage-route-tag');
            const fillEl = document.getElementById('stage-progress-fill');
            const txtEl = document.getElementById('stage-progress-txt');
            const badgeEl = document.getElementById('stage-level-badge');
            if (numEl) numEl.innerText = currentLevel;
            if (nameEl) nameEl.innerText = getSwordName(currentLevel, currentRoute);
            if (fillEl) fillEl.style.width = `${Math.min(100, (currentLevel / 40) * 100)}%`;
            if (txtEl) txtEl.innerText = `${currentLevel} / 40강`;
            if (badgeEl) {
                const tier = currentLevel >= 36 ? 5 : currentLevel >= 30 ? 4 : currentLevel >= 20 ? 3 : currentLevel >= 10 ? 2 : currentLevel >= 1 ? 1 : 0;
                badgeEl.setAttribute('data-tier', tier);
            }
            if (tagEl) {
                const names = { dongryul: '✨ 동율루트', anime: '🎬 애니루트', club: '🎨 동아리루트A', club2: '🎨 동아리루트B', basic: '⚔️ 기본루트' };
                tagEl.innerText = routeKey ? (names[routeKey] || names.basic) : '';
                tagEl.setAttribute('data-route', routeKey);
                tagEl.style.display = routeKey ? 'inline-flex' : 'none';
            }
        }

        let _lastIdleDrawTs = 0;
        let _lastIdleStateKey = '';

        function gameLoop(timestamp) {
            if (!lastTime) lastTime = timestamp;
            const dt = timestamp - lastTime;
            lastTime = timestamp;

            // 저사양 태블릿 최적화: 대기(IDLE) 상태에서는 상태 변경 시에만 즉시 갱신, 평소에는 250ms(4fps)로 절전 렌더링
            const isCanvasActive = (
                hammerState !== 'IDLE' ||
                isFever ||
                swingActive ||
                swingShakeTime > 0 ||
                swingSlashArcs.length > 0 ||
                (typeof swingParticles !== 'undefined' && swingParticles.length > 0) ||
                (typeof swingFloatTexts !== 'undefined' && swingFloatTexts.length > 0)
            );
            const idleStateKey = `${currentLevel}|${currentRoute}|${activeItems.success?1:0}${activeItems.fail?1:0}${activeItems.downgrade?1:0}${activeItems.protect?1:0}|${isFever?1:0}`;
            if (!isCanvasActive && idleStateKey === _lastIdleStateKey && (timestamp - _lastIdleDrawTs) < 250) {
                updateDispatchTick(dt);
                requestAnimationFrame(gameLoop);
                return;
            }
            _lastIdleStateKey = idleStateKey;
            _lastIdleDrawTs = timestamp;

            if(canvas.width !== 450) { canvas.width = 450; canvas.height = 450; }
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            
            let suspenseShakeX = 0, suspenseShakeY = 0, flashAlpha = 0;
            let evoFloatY = 0, evoScale = 1, evoProgress = 0, evoGlowAlpha = 0;

            if (hammerState === 'SWING_BACK') {
                evoProgress = Math.min(1, enhanceChargeElapsed / ENHANCE_CHARGE_DURATION);
                evoFloatY = -Math.sin(evoProgress * Math.PI * 0.5) * (currentLevel >= 20 ? 30 : 24);
                evoScale = 1 + evoProgress * (currentLevel >= 20 ? 0.1 : 0.07);
                // 20단계부터 진동 폭 대폭 강화
                const vibAmp = currentLevel >= 20
                    ? (10 + evoProgress * 14)
                    : (4 + evoProgress * 5);
                suspenseShakeX = (Math.random() - 0.5) * vibAmp;
                suspenseShakeY = (Math.random() - 0.5) * vibAmp;
                evoGlowAlpha = Math.pow(evoProgress, 1.8) * (currentLevel >= 20 ? 0.65 : 0.45);
                flashAlpha = Math.pow(evoProgress, 3.2) * (currentLevel >= 20 ? 0.62 : 0.45);
            } else if (hammerState === 'SUSPENSE') {
                // 30단계 이상: 공중 부양 상태에서 에너지가 극대화되는 진화 서스펜스
                let intensity = 1 - Math.max(0, suspenseTime / suspenseDuration);
                evoProgress = intensity;
                evoFloatY = -30 - intensity * (currentLevel >= 36 ? 18 : 12);
                evoScale = 1.08 + intensity * 0.14 + Math.sin(Date.now() * 0.04) * 0.02;
                let shake = 12 + intensity * (currentLevel >= 36 ? 28 : 22);
                suspenseShakeX = (Math.random() - 0.5) * shake;
                suspenseShakeY = (Math.random() - 0.5) * shake;
                evoGlowAlpha = 0.55 + intensity * 0.45;
                flashAlpha = Math.pow(intensity, 3.4);
            } else if (hammerState === 'RESCUE_HELPER_ANIM') {
                if (rescueAnimElapsed < 380) {
                    const sh = 14 * (1 - rescueAnimElapsed / 380) + 4;
                    suspenseShakeX = (Math.random() - 0.5) * sh;
                    suspenseShakeY = (Math.random() - 0.5) * sh;
                }
            } else if (hammerState === 'RESCUE_QUIZ_ANIM') {
                const sh = rescueAnimElapsed < 360 ? 15 : 4.5;
                suspenseShakeX = (Math.random() - 0.5) * sh;
                suspenseShakeY = (Math.random() - 0.5) * sh;
            } else if (hammerState === 'RESCUE_COIN_ANIM') {
                const sh = rescueAnimElapsed < 360 ? 14 : 3;
                suspenseShakeX = (Math.random() - 0.5) * sh;
                suspenseShakeY = (Math.random() - 0.5) * sh;
            } else if (hammerState === 'RESCUE_PENDING' || hammerState === 'RESCUE_COIN_PENDING') {
                suspenseShakeX = (Math.random() - 0.5) * 4;
                suspenseShakeY = (Math.random() - 0.5) * 4;
            } else if (hammerState === 'HIT') {
                if (wasSuspense) {
                    flashAlpha = Math.max(0, hitEffectTime / 600);
                } else if (hitEffectResult === 'GREAT' || hitEffectResult === 'SUCCESS') {
                    flashAlpha = Math.max(0, (hitEffectTime / 250) * 0.55);
                } else {
                    flashAlpha = Math.max(0, (hitEffectTime / 250) * 0.25);
                }
            }

            const swingShakeX = swingShakeTime > 0 ? (Math.random() - 0.5) * 6 : 0;
            const swingShakeY = swingShakeTime > 0 ? (Math.random() - 0.5) * 6 : 0;
            const cx = (canvas.width / 2) + suspenseShakeX + swingShakeX;
            const cy = (canvas.height * 0.75) + suspenseShakeY + swingShakeY;

            // 공중 부양 진화 오라 (검 뒤쪽 렌더링)
            if (hammerState === 'SWING_BACK' || hammerState === 'SUSPENSE') {
                drawEvolutionAura(ctx, cx, cy - 100 + evoFloatY, evoProgress, hammerState === 'SUSPENSE', currentLevel);
            }

            if (!(hammerState === 'HIT' && hitEffectResult === 'DESTROY' && hitEffectTime < 200)) {
                const st = getSwingTransform();
                ctx.save();
                ctx.translate(cx + st.tx, cy - 60 + st.ty + evoFloatY);
                ctx.rotate(st.rot);
                ctx.scale(st.sc * evoScale, st.sc * evoScale);
                if (evoGlowAlpha > 0) {
                    ctx.shadowColor = (currentLevel >= 36 && hammerState === 'SUSPENSE') ? '#7dd3fc' : '#ffffff';
                    ctx.shadowBlur = 14 + evoGlowAlpha * 28;
                }
                drawSwordOnContext(ctx, currentLevel, 0, 60, 1, true);
                ctx.restore();
            }

            updateStageHud();
            updateAndDrawSwingFX(ctx, dt);
            drawActiveItemsOnCanvas(ctx);

            if (hammerState === 'SWING_BACK') {
                enhanceChargeElapsed += Math.min(dt, 50);
                if (enhanceChargeElapsed >= ENHANCE_CHARGE_DURATION) {
                    if (currentLevel >= 30) {
                        hammerState = 'SUSPENSE';
                        suspenseDuration = currentLevel >= 36 ? 2500 : 1500;
                        suspenseTime = suspenseDuration;
                        wasSuspense = true;
                    } else {
                        hammerState = 'HIT'; hitEffectTime = 350; hitEffectMaxTime = 350; wasSuspense = false;
                        resolveResult();
                    }
                }
            } else if (hammerState === 'SUSPENSE') {
                suspenseTime -= dt;
                if (suspenseTime <= 0) { hammerState = 'HIT'; hitEffectTime = 600; resolveResult(); }
            } else if (hammerState === 'RESCUE_HELPER_ANIM') {
                rescueAnimElapsed += Math.min(dt, 50);
                if (rescueAnimElapsed >= 380 && !rescueAnimStage2Played) {
                    rescueAnimStage2Played = true;
                    playSfx('RESCUE');
                }
                drawRescueHelperBarrierAnim(ctx, cx, cy - 100, rescueAnimElapsed, rescueAnimDuration, dt);
                if (rescueAnimElapsed >= rescueAnimDuration) {
                    completeRescueHelper();
                }
            } else if (hammerState === 'RESCUE_QUIZ_ANIM') {
                rescueAnimElapsed += Math.min(dt, 50);
                if (rescueAnimElapsed >= 360 && !rescueAnimStage2Played) {
                    rescueAnimStage2Played = true;
                    playSfx('TIME_STOP');
                }
                drawRescueQuizTimeStopAnim(ctx, cx, cy - 100, rescueAnimElapsed, rescueAnimDuration, dt, false);
                if (rescueAnimElapsed >= rescueAnimDuration) {
                    hammerState = 'RESCUE_PENDING';
                    playSfx('EMERGENCY');
                    addLog(`🚨 [파괴 위기!] 긴급 과학 퀴즈 발동! 30초 내에 1문제를 맞혀 Lv.${currentLevel} 검을 지켜내세요!`, 'c-d');
                    openRescueQuiz();
                }
            } else if (hammerState === 'RESCUE_COIN_ANIM') {
                rescueAnimElapsed += Math.min(dt, 50);
                if (rescueAnimElapsed >= 360 && !rescueAnimStage2Played) {
                    rescueAnimStage2Played = true;
                    playSfx('COIN_TOSS');
                }
                drawRescueCoinIntroAnim(ctx, cx, cy - 100, rescueAnimElapsed, rescueAnimDuration, false);
                if (rescueAnimElapsed >= rescueAnimDuration) {
                    hammerState = 'RESCUE_COIN_PENDING';
                    addLog(`🪙 [파괴 위기!] 운명의 동전 뒤집기 발동! 앞면이 나오면 Lv.${currentLevel} 검을 지켜냅니다!`, 'c-f');
                    openRescueCoinModal();
                }
            } else if (hammerState === 'RESCUE_COIN_PENDING') {
                drawRescueCoinIntroAnim(ctx, cx, cy - 100, rescueAnimDuration, rescueAnimDuration, true);
            } else if (hammerState === 'RESCUE_PENDING') {
                drawRescueQuizTimeStopAnim(ctx, cx, cy - 100, rescueAnimDuration, rescueAnimDuration, dt, true);
            } else if (hammerState === 'HIT') {
                if (hitEffectTime > hitEffectMaxTime) hitEffectMaxTime = hitEffectTime;
                hitEffectTime -= dt;
                drawEffect(ctx, cx, cy - 100, hitEffectResult);
                if (hitEffectTime <= 0) {
                    hammerState = 'IDLE'; hitEffectMaxTime = 0; isAnimating = false; btnEnhance.disabled = false; wasSuspense = false;
                    updateTierLockUI();
                }
            }

            if (flashAlpha > 0) {
                ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            }

            if (isFever) {
                feverTime -= dt;
                if (feverTime <= 0) {
                    isFever = false;
                    addLog("🌈 피버 타임 종료!", "c-m");
                    updateProbUI();
                    if (!isAnimating) btnEnhance.disabled = false;
                }
            }
            if (feverCooldown > 0) {
                feverCooldown -= dt;
                if (feverCooldown <= 0 && isFever) { isAnimating = false; btnEnhance.disabled = false; }
            }

            updateDispatchTick(dt);
            requestAnimationFrame(gameLoop);
        }

        /** --- INVENTORY & DICT --- */
        function toggleOfferMode() {
            if (isAnimating) return;
            const hasAnySword = inventory.some(item => getInvLevel(item) !== null && getInvLevel(item) > 0);
            if (!isOfferingMode && !hasAnySword) {
                addLog("인벤토리에 재물로 바칠 검(Lv.1 이상)이 없습니다!", "c-d");
                return;
            }
            if (isOfferingMode) {
                isOfferingMode = false;
            } else {
                isOfferingMode = true;
                addLog("🔥 재물로 바칠 인벤토리의 검을 선택하세요!", "c-info");
            }
            updateInventoryUI();
        }

        function updateInventoryUI() {
            const offerBtn = document.getElementById('btn-offer-sword');
            if (offerBtn) {
                if (isOfferingMode) {
                    offerBtn.classList.add('active-mode');
                    offerBtn.innerText = '✨ 재물로 바칠 검을 클릭하세요 (취소)';
                } else if (offeredInvIdx !== null && inventory[offeredInvIdx] !== null) {
                    offerBtn.classList.add('active-mode');
                    const offLvl = getInvLevel(inventory[offeredInvIdx]);
                    const bonus = (offLvl / 4).toFixed(1);
                    offerBtn.innerText = `🔥 재물 선택됨: Lv.${offLvl} (+${bonus}% / -${bonus}%)`;
                } else {
                    offerBtn.classList.remove('active-mode');
                    offerBtn.innerText = '🔥 검 재물로 바치기';
                }
            }

            for (let i = 0; i < 3; i++) {
                const slot = document.getElementById(`inv-${i}`);
                slot.innerHTML = '';
                slot.classList.remove('wiggle', 'offered');
                if (inventory[i] !== null) {
                    const invLvl = getInvLevel(inventory[i]);
                    const invRoute = getInvRoute(inventory[i]);
                    const c = document.createElement('canvas');
                    c.width = 60; c.height = 60; c.style.width = '100%'; c.style.height = '100%';
                    drawSwordOnContext(c.getContext('2d'), invLvl, 30, 45, 0.3, false, invRoute);
                    slot.appendChild(c);
                    const lvlTxt = document.createElement('div');
                    lvlTxt.className = 'inv-lvl'; lvlTxt.innerText = `Lv.${invLvl}`;
                    slot.appendChild(lvlTxt);

                    if (isOfferingMode && invLvl > 0) {
                        slot.classList.add('wiggle');
                    }
                    if (offeredInvIdx === i) {
                        slot.classList.add('offered');
                        const badge = document.createElement('div');
                        badge.className = 'inv-offer-badge';
                        badge.innerText = '재물 선택됨';
                        slot.appendChild(badge);
                    }
                } else {
                    slot.innerText = "+"; slot.style.fontSize = "2rem"; slot.style.color = "#ccc";
                }
            }
        }

        function saveToInventory() {
            if (isAnimating) return;
            const emptyIdx = inventory.indexOf(null);
            if (emptyIdx !== -1) {
                inventory[emptyIdx] = { level: currentLevel, route: currentRoute };
                currentLevel = 0;
                currentRoute = 'basic';
                addLog(`검을 보관했습니다. 새 검을 꺼냅니다.`, "c-info");
                syncItemAvailability();
                updateInventoryUI(); updateProbUI(); updateTierLockUI(); triggerAutoSave();
            } else {
                addLog("보관함이 가득 찼습니다!", "c-d");
            }
        }

        function handleInventoryClick(idx) {
            if (isAnimating) return;
            const item = inventory[idx];
            const itemLvl = getInvLevel(item);
            const itemRoute = getInvRoute(item);

            if (isOfferingMode) {
                if (itemLvl === null || itemLvl <= 0) {
                    addLog("Lv.1 이상의 검만 재물로 바칠 수 있습니다!", "c-d");
                    return;
                }
                if (offeredInvIdx === idx) {
                    offeredInvIdx = null;
                    addLog("재물 선택을 해제했습니다.", "c-m");
                } else {
                    offeredInvIdx = idx;
                    const bonus = (itemLvl / 4).toFixed(1);
                    addLog(`🔥 Lv.${itemLvl} 검을 재물로 선택했습니다! (성공 +${bonus}%, 실패 -${bonus}%)`, "c-s");
                }
                isOfferingMode = false;
                updateInventoryUI();
                updateProbUI();
                return;
            }

            if (itemLvl !== null) {
                if (offeredInvIdx === idx) {
                    offeredInvIdx = null;
                }
                const tempLvl = currentLevel;
                const tempRoute = currentRoute;
                currentLevel = itemLvl;
                currentRoute = itemRoute;
                if (tempLvl > 0) {
                    inventory[idx] = { level: tempLvl, route: tempRoute };
                    addLog(`Lv.${itemLvl} 검을 꺼내고 Lv.${tempLvl} 검을 넣었습니다.`, "c-info");
                } else {
                    inventory[idx] = null;
                    addLog(`Lv.${itemLvl} 검을 꺼냈습니다.`, "c-info");
                }
                syncItemAvailability();
                updateInventoryUI(); updateProbUI(); updateTierLockUI(); updateSwordShopUI(); triggerAutoSave();
            }
        }

        /* 검 이름 데이터는 swords-data.js로 분리됨 */

        function getSwordName(lvl, route = currentRoute) {
            if (route === 'dongryul' && DONGRYUL_SWORD_NAMES[lvl]) {
                return DONGRYUL_SWORD_NAMES[lvl];
            }
            if (route === 'anime' && ANIME_SWORD_NAMES[lvl]) {
                return ANIME_SWORD_NAMES[lvl];
            }
            if (route === 'club' && CLUB_SWORD_NAMES[lvl]) {
                return CLUB_SWORD_NAMES[lvl];
            }
            if (route === 'club2' && CLUB2_SWORD_NAMES[lvl]) {
                return CLUB2_SWORD_NAMES[lvl];
            }
            return lvl < BASIC_SWORD_NAMES.length ? BASIC_SWORD_NAMES[lvl] : `초월검 [${lvl}단계]`;
        }

        function openDictionary() {
            const content = document.getElementById('dict-content');
            content.innerHTML = '';

            const appendSection = (parent, title, start, end, route, badgeBg) => {
                let discoveredCount = 0;
                const totalCount = end - start + 1;
                const isDiscovered = (lvl) => {
                    if (lvl >= 11 && lvl <= 40) {
                        return unlockedRouteLevels[route] && unlockedRouteLevels[route].has(lvl);
                    }
                    return unlockedLevels.has(lvl);
                };
                for (let i = start; i <= end; i++) {
                    if (isDiscovered(i)) discoveredCount++;
                }

                const header = document.createElement('div');
                header.style.cssText = `font-size:1.55rem; font-weight:bold; margin:12px 0 14px 0; padding:6px 16px; background:${discoveredCount > 0 ? badgeBg : "#bdc3c7"}; color:${discoveredCount > 0 && (badgeBg === '#2980b9' || badgeBg === '#8e44ad' || badgeBg === '#e74c3c' || badgeBg === '#27ae60' || badgeBg === '#16a085') ? '#fff' : '#2c3e50'}; border:3px solid var(--border-color); display:inline-block; border-radius:6px;`;
                header.innerText = `${title} (${discoveredCount}/${totalCount})`;
                parent.appendChild(header);

                const grid = document.createElement('div');
                grid.style.cssText = "display:grid; grid-template-columns:repeat(auto-fill, minmax(130px, 1fr)); gap:16px; margin-bottom:18px;";

                for (let i = start; i <= end; i++) {
                    const unlocked = isDiscovered(i);
                    const card = document.createElement('div');
                    card.className = `dict-card ${unlocked ? '' : 'locked'}`;
                    const canv = document.createElement('canvas');
                    canv.width = 120; canv.height = 120;
                    const tctx = canv.getContext('2d');
                    const nameTxt = document.createElement('div');
                    nameTxt.className = 'dict-name';

                    if (unlocked) {
                        drawSwordOnContext(tctx, i, 60, 90, 0.6, false, route);
                        nameTxt.innerText = `Lv.${i} ${getSwordName(i, route)}`;
                    } else {
                        tctx.font = "bold 50px 'Noto Sans KR', sans-serif";
                        tctx.fillStyle = "#999"; tctx.textAlign = "center"; tctx.fillText("?", 60, 80);
                        nameTxt.innerText = `Lv.${i} 미발견`;
                    }
                    card.appendChild(canv); card.appendChild(nameTxt); grid.appendChild(card);
                }
                parent.appendChild(grid);
            };

            // 1. 공통 구간 (0~10단계)
            appendSection(content, "🌱 공통 구간 (0~10단계)", 0, 10, 'basic', '#f1c40f');

            // 2. 분기 안내 배너 (10강 -> 11강 갈래길, 각 루트별 40강 최종 검)
            const branchBanner = document.createElement('div');
            branchBanner.className = 'route-branch-banner';
            branchBanner.innerText = '🔀 10강에서 강화 성공 시 갈래길 분기! (11~40단계: 루트별 고유 최종 40강)';
            content.appendChild(branchBanner);

            // 2-A. 기본루트 (11~40단계)
            const basicBox = document.createElement('div');
            basicBox.className = 'dict-route-box basic-box';
            appendSection(basicBox, "⚔️ 기본루트 (11~40단계 · 초월 포함)", 11, 40, 'basic', '#2980b9');
            content.appendChild(basicBox);

            // 2-B. 동율루트 (11~40단계)
            const dongBox = document.createElement('div');
            dongBox.className = 'dict-route-box dongryul-box';
            appendSection(dongBox, "✨ 동율루트 (11~40단계 · 초월 포함)", 11, 40, 'dongryul', '#8e44ad');
            content.appendChild(dongBox);

            // 2-C. 애니루트 (11~40단계)
            const animeBox = document.createElement('div');
            animeBox.className = 'dict-route-box anime-box';
            appendSection(animeBox, "🎬 애니루트 (11~40단계 · 초월 포함)", 11, 40, 'anime', '#e74c3c');
            content.appendChild(animeBox);

            // 2-D. 동아리루트A (11~40단계)
            const clubBox = document.createElement('div');
            clubBox.className = 'dict-route-box club-box';
            appendSection(clubBox, "🎨 동아리루트A (11~40단계 · 초월 포함)", 11, 40, 'club', '#27ae60');
            content.appendChild(clubBox);

            // 2-E. 동아리루트B (11~40단계)
            const club2Box = document.createElement('div');
            club2Box.className = 'dict-route-box club2-box';
            appendSection(club2Box, "🎨 동아리루트B (11~40단계 · 초월 포함)", 11, 40, 'club2', '#16a085');
            content.appendChild(club2Box);

            document.getElementById('dict-modal').style.display = 'flex';
        }

        const MAX_LOG_COUNT = 100;
        function addLog(msg, className) {
            const p = document.createElement('div');
            p.className = className;
            p.innerText = `- ${msg}`;
            logContainer.prepend(p);
            while (logContainer.children.length > MAX_LOG_COUNT) {
                logContainer.removeChild(logContainer.lastElementChild);
            }
            const ticker = document.getElementById('latest-log-ticker');
            if (ticker) {
                ticker.className = className || '';
                ticker.innerText = msg;
                ticker.title = msg;
            }
        }

        function toggleLogPanel() {
            const logEl = document.getElementById('log-container');
            const btn = document.getElementById('btn-toggle-log');
            if (!logEl || !btn) return;
            const collapsed = logEl.classList.toggle('collapsed');
            btn.innerText = collapsed ? '펼치기 ▼' : '접기 ▲';
        }

        /** --- 교사용 실시간 현황판(live_status) 전송 로직 --- */
        const LIVE_PROFILE_STORAGE_KEY = 'sword_live_student_profile_v1';
        const LIVE_REPORT_INTERVAL_MS = 12000; // 무료 한도 절약: 최소 12초 간격으로 묶어서 전송
        let liveStudentProfile = null;
        let lastLiveReportTime = 0;
        let liveReportTimerId = null;
        let pendingLiveAction = '활동 중';

        function loadSavedStudentProfile() {
            try {
                const raw = localStorage.getItem(LIVE_PROFILE_STORAGE_KEY);
                if (!raw) return;
                const parsed = JSON.parse(raw);
                if (parsed && parsed.grade && parsed.classNum && parsed.number) {
                    liveStudentProfile = parsed;
                    const gEl = document.getElementById('live-grade');
                    const cEl = document.getElementById('live-class');
                    const nEl = document.getElementById('live-number');
                    const nameEl = document.getElementById('live-name');
                    if (gEl && !gEl.value) gEl.value = parsed.grade;
                    if (cEl && !cEl.value) cEl.value = parsed.classNum;
                    if (nEl && !nEl.value) nEl.value = parsed.number;
                    if (nameEl && !nameEl.value && parsed.name) nameEl.value = parsed.name;
                    updateStudentHudBadge();
                }
            } catch (e) { /* 무시 */ }
        }

        function saveStudentProfile(grade, classNum, number, name) {
            const studentId = `${grade}${classNum}${String(number).padStart(2, '0')}`;
            liveStudentProfile = {
                grade,
                classNum,
                number,
                studentId,
                docId: `${grade}-${classNum}-${number}`,
                name: (name || '').trim()
            };
            try {
                localStorage.setItem(LIVE_PROFILE_STORAGE_KEY, JSON.stringify(liveStudentProfile));
            } catch (e) { /* 무시 */ }
            updateStudentHudBadge();
            initTeacherGiftListener();
        }

        function updateStudentHudBadge() {
            const badge = document.getElementById('hud-student-badge');
            if (!badge) return;
            if (!liveStudentProfile) {
                badge.style.display = 'none';
                return;
            }
            const label = liveStudentProfile.name
                ? `👤 ${liveStudentProfile.studentId} ${liveStudentProfile.name}`
                : `👤 ${liveStudentProfile.studentId}`;
            badge.innerText = label;
            badge.style.display = 'inline-flex';
        }

        function promptEditStudentProfile() {
            const curId = liveStudentProfile ? `${liveStudentProfile.grade}-${liveStudentProfile.classNum}-${liveStudentProfile.number}` : '';
            const input = prompt('학번을 "학년-반-번호" 형식으로 입력하세요 (예: 1-2-15)', curId);
            if (!input) return;
            const parts = input.trim().split(/[-.\s]+/).map(v => parseInt(v, 10));
            if (parts.length < 3 || parts.some(v => isNaN(v) || v < 1)) {
                alert('올바른 형식(예: 1-2-15)으로 입력해 주세요.');
                return;
            }
            const nameInput = prompt('이름을 입력하세요 (선택, 비워두려면 확인)', liveStudentProfile ? liveStudentProfile.name : '');
            saveStudentProfile(parts[0], parts[1], parts[2], nameInput || '');
            reportLiveStatus('학생 정보 변경', true);
        }

        function flushLiveStatusReport() {
            liveReportTimerId = null;
            if (!liveStudentProfile || typeof window.updateFirebaseLiveStatus !== 'function') return;
            lastLiveReportTime = Date.now();

            const acc = quizTotalAnswered > 0
                ? Math.round((quizTotalCorrect / quizTotalAnswered) * 1000) / 10
                : null;
            const quizBadgeEl = document.getElementById('active-quiz-badge');
            const quizTitle = quizBadgeEl ? quizBadgeEl.innerText.trim() : '';

            window.updateFirebaseLiveStatus({
                docId: liveStudentProfile.docId,
                grade: liveStudentProfile.grade,
                classNum: liveStudentProfile.classNum,
                number: liveStudentProfile.number,
                studentId: liveStudentProfile.studentId,
                name: liveStudentProfile.name,
                currentLevel,
                maxLevel: Math.max(playerStats.maxLevel || 0, currentLevel),
                route: currentLevel >= 11 ? currentRoute : 'common',
                swordName: `Lv.${currentLevel} ${getSwordName(currentLevel, currentRoute)}`,
                enhanceCount: playerStats.enhanceCount,
                problemsSolved: playerStats.problemsSolved,
                quizTotalAnswered,
                quizTotalCorrect,
                quizAccuracy: acc,
                gold: Math.round(gold * 10) / 10,
                lastAction: pendingLiveAction || '활동 중',
                quizTitle,
                version: GAME_VERSION
            });
        }

        /** --- 교사 선물 실시간 수신 및 적용 로직 (v35.16) --- */
        const claimedTeacherGiftIds = new Set();
        let giftToastTimerId = null;

        const TEACHER_GIFT_LABELS = {
            gold: '💰 골드',
            success: '⚡ 성공 확률 증가 물약',
            fail: '🛡️ 실패 확률 감소 물약',
            downgrade: '📉 파괴 완화권',
            protect: '💎 장비 파괴 보호권'
        };

        function showTeacherGiftToast(title, body, extraMsg = '') {
            const toast = document.getElementById('teacher-gift-toast');
            if (!toast) return;
            const msgHtml = extraMsg ? `<div class="gift-toast-msg">💬 "${extraMsg}"</div>` : '';
            toast.innerHTML = `<div class="gift-toast-title">${title}</div><div class="gift-toast-body">${body}</div>${msgHtml}`;
            toast.classList.add('show');
            if (giftToastTimerId) clearTimeout(giftToastTimerId);
            giftToastTimerId = setTimeout(() => {
                toast.classList.remove('show');
            }, 5000);
        }

        function handleIncomingTeacherGifts(pendingGifts) {
            if (!liveStudentProfile || !Array.isArray(pendingGifts) || pendingGifts.length === 0) return;

            const unseen = [];
            for (const g of pendingGifts) {
                if (!g || !g.id || claimedTeacherGiftIds.has(g.id)) continue;
                claimedTeacherGiftIds.add(g.id);
                unseen.push(g);
            }
            if (unseen.length === 0) return;

            const summaryParts = [];
            let latestMsg = '';

            unseen.forEach(g => {
                const amt = Math.max(1, Number(g.amount) || 1);
                if (g.itemType === 'gold') {
                    addGold(amt);
                    updateGoldUI();
                    summaryParts.push(`💰 ${amt.toLocaleString()}G`);
                    addLog(`🎁 [선생님 선물] ${amt.toLocaleString()}G를 받았습니다!${g.message ? ' (' + g.message + ')' : ''}`, 'c-s');
                } else if (['success', 'fail', 'downgrade', 'protect'].includes(g.itemType)) {
                    items[g.itemType] = (Number(items[g.itemType]) || 0) + amt;
                    const label = TEACHER_GIFT_LABELS[g.itemType] || g.itemType;
                    summaryParts.push(`${label} ×${amt}`);
                    addLog(`🎁 [선생님 선물] ${label} ${amt}개를 받았습니다!${g.message ? ' (' + g.message + ')' : ''}`, 'c-s');
                }
                if (g.message) latestMsg = g.message;
            });

            if (typeof updateItemUI === 'function') updateItemUI();
            if (typeof syncItemAvailability === 'function') syncItemAvailability();
            if (typeof playSfx === 'function') playSfx('GREAT');

            if (summaryParts.length > 0) {
                showTeacherGiftToast(
                    '🎁 선생님으로부터 선물이 도착했습니다!',
                    summaryParts.join(' · '),
                    latestMsg
                );
                triggerAutoSave(true);
            }

            if (typeof window.ackTeacherGifts === 'function') {
                window.ackTeacherGifts(liveStudentProfile.docId, unseen);
            }
        }

        function initTeacherGiftListener() {
            if (!liveStudentProfile || !liveStudentProfile.docId) return;
            if (typeof window.subscribeTeacherGifts === 'function') {
                window.subscribeTeacherGifts(liveStudentProfile.docId, handleIncomingTeacherGifts);
            }
        }

        /** --- 교사 실시간 수업 통제 · 공지 · 돌발 이벤트 · 학급 미션 (v35.16) --- */
        let activeDoubleGoldEndsAt = 0;
        let lastSeenNoticeId = null;
        let lastClaimedEventId = null;
        let lastClaimedMissionId = null;
        let classroomNoticeTimerId = null;

        function isDoubleGoldEventActive() {
            return activeDoubleGoldEndsAt > Date.now();
        }

        function dismissClassroomNotice() {
            const el = document.getElementById('classroom-notice-banner');
            if (el) el.classList.remove('show');
        }

        async function emergencyUnlockPause() {
            const code = prompt('교사용 비상 해제 코드를 입력하세요:');
            if (code === null) return;
            if (code.trim() !== '1206') {
                alert('코드가 올바르지 않습니다.');
                return;
            }
            try {
                if (typeof window.clearClassroomPause === 'function') {
                    await window.clearClassroomPause();
                }
                const pauseOverlay = document.getElementById('classroom-pause-overlay');
                if (pauseOverlay) pauseOverlay.classList.remove('active');
                alert('일시정지가 해제되었습니다.');
            } catch (err) {
                console.warn('비상 해제 실패:', err);
                alert('해제 중 오류가 발생했습니다. 현황판에서 다시 시도해 주세요.');
            }
        }

        function showClassroomNotice(text) {
            const banner = document.getElementById('classroom-notice-banner');
            const textEl = document.getElementById('classroom-notice-text');
            if (!banner || !textEl) return;
            textEl.innerText = `📢 ${text}`;
            banner.classList.add('show');
            if (typeof playSfx === 'function') playSfx('SUCCESS');
            if (classroomNoticeTimerId) clearTimeout(classroomNoticeTimerId);
            classroomNoticeTimerId = setTimeout(dismissClassroomNotice, 10000);
        }

        function updateClassroomLiveStrip() {
            const strip = document.getElementById('classroom-live-strip');
            const eventPill = document.getElementById('class-event-pill');
            const missionBar = document.getElementById('class-mission-bar');
            if (!strip || !eventPill || !missionBar) return;

            const remMs = activeDoubleGoldEndsAt - Date.now();
            if (remMs > 0) {
                const sec = Math.ceil(remMs / 1000);
                eventPill.innerText = `⚡ 돌발 이벤트: 퀴즈 골드 2배! (${sec}초)`;
                eventPill.style.display = 'inline-flex';
            } else {
                eventPill.style.display = 'none';
            }

            const showStrip = (eventPill.style.display !== 'none') || (missionBar.style.display !== 'none');
            strip.style.display = showStrip ? 'flex' : 'none';
        }

        setInterval(updateClassroomLiveStrip, 1000);

        function handleClassroomControlUpdate(ctrl) {
            const pauseOverlay = document.getElementById('classroom-pause-overlay');
            const pauseMsg = document.getElementById('pause-overlay-msg');
            const missionBar = document.getElementById('class-mission-bar');
            const missionTitle = document.getElementById('class-mission-title');
            const missionFill = document.getElementById('class-mission-fill');
            const missionProg = document.getElementById('class-mission-progress');

            if (!ctrl) {
                if (pauseOverlay) pauseOverlay.classList.remove('active');
                if (missionBar) missionBar.style.display = 'none';
                activeDoubleGoldEndsAt = 0;
                updateClassroomLiveStrip();
                return;
            }

            // 1. 화면 일시정지 (집중 모드 — 30분 경과 시 자동 만료)
            const PAUSE_EXPIRE_MS = 30 * 60 * 1000;
            const isPauseExpired = Boolean(ctrl.pausedAt && (Date.now() - Number(ctrl.pausedAt) > PAUSE_EXPIRE_MS));
            if (pauseOverlay) {
                if (ctrl.paused && !isPauseExpired) {
                    if (pauseMsg) pauseMsg.innerText = ctrl.pauseMessage || '선생님을 봐주세요.';
                    pauseOverlay.classList.add('active');
                } else {
                    pauseOverlay.classList.remove('active');
                }
            }

            // 2. 실시간 공지 배너
            if (ctrl.notice && ctrl.notice.id && ctrl.notice.id !== lastSeenNoticeId) {
                lastSeenNoticeId = ctrl.notice.id;
                if (Date.now() - (ctrl.notice.sentAt || 0) < 60000) {
                    showClassroomNotice(ctrl.notice.text || '');
                }
            }

            // 3. 교사 발동 돌발 이벤트
            if (ctrl.event && ctrl.event.id && (ctrl.event.endsAt || 0) > Date.now()) {
                const rem = ctrl.event.endsAt - Date.now();
                if (ctrl.event.type === 'DOUBLE_GOLD') {
                    activeDoubleGoldEndsAt = ctrl.event.endsAt;
                    if (ctrl.event.id !== lastClaimedEventId) {
                        lastClaimedEventId = ctrl.event.id;
                        showTeacherGiftToast('⚡ 돌발 이벤트 시작!', '1분간 퀴즈 정답 골드 2배!', '지금 바로 퀴즈를 풀어보세요!');
                        addLog('⚡ [돌발 이벤트] 선생님이 1분간 퀴즈 골드 2배 이벤트를 발동했습니다!', 'c-s');
                    }
                } else if (ctrl.event.type === 'FEVER' && ctrl.event.id !== lastClaimedEventId) {
                    lastClaimedEventId = ctrl.event.id;
                    isFever = true;
                    feverTime = Math.max(feverTime || 0, Math.min(rem, 30000));
                    feverCooldown = 0;
                    updateEnhanceBtnText();
                    updateProbUI();
                    showTeacherGiftToast('🌈 돌발 피버 타임!', '30초간 골드 소모 없이 광클 강화!', '지금 바로 강화 버튼을 눌러보세요!');
                    addLog('🌈 [돌발 이벤트] 선생님이 30초간 피버 타임을 발동했습니다!', 'c-s');
                }
            } else {
                activeDoubleGoldEndsAt = 0;
            }

            // 4. 학급 공동 미션
            if (ctrl.mission && ctrl.mission.active && missionBar) {
                const target = Math.max(1, Number(ctrl.mission.target) || 100);
                const cur = Math.max(0, Number(ctrl.mission.current) || 0);
                const pct = Math.min(100, Math.round((cur / target) * 100));
                missionBar.style.display = 'flex';
                if (missionTitle) missionTitle.innerText = `🎯 ${ctrl.mission.title || '학급 공동 미션'}`;
                if (missionFill) missionFill.style.width = `${pct}%`;
                if (missionProg) missionProg.innerText = `${cur} / ${target} (${pct}%)`;

                if (ctrl.mission.completed && ctrl.mission.id && ctrl.mission.id !== lastClaimedMissionId) {
                    lastClaimedMissionId = ctrl.mission.id;
                    const rType = ctrl.mission.rewardType || 'protect';
                    const rAmt = Math.max(1, Number(ctrl.mission.rewardAmount) || 1);
                    if (rType === 'gold') {
                        addGold(rAmt);
                        updateGoldUI();
                    } else if (['success', 'fail', 'downgrade', 'protect'].includes(rType)) {
                        items[rType] = (Number(items[rType]) || 0) + rAmt;
                        updateItemUI();
                    }
                    const rLabel = rType === 'gold' ? `💰 ${rAmt.toLocaleString()}G` : `${TEACHER_GIFT_LABELS[rType] || rType} ×${rAmt}`;
                    showTeacherGiftToast('🎉 학급 공동 미션 달성!', `보상 지급: ${rLabel}`, '우리 반 모두가 함께 해냈습니다!');
                    addLog(`🎉 [학급 공동 미션 달성!] 보상(${rLabel})이 지급되었습니다!`, 'c-s');
                    triggerAutoSave(true);
                }
            } else if (missionBar) {
                missionBar.style.display = 'none';
            }

            updateClassroomLiveStrip();
        }

        window.onFirebaseModuleReady = function() {
            initTeacherGiftListener();
            if (typeof window.subscribeClassroomControl === 'function') {
                window.subscribeClassroomControl(handleClassroomControlUpdate);
            }
        };

        function reportLiveStatus(actionLabel = '활동 중', force = false) {
            if (!liveStudentProfile) return;
            pendingLiveAction = actionLabel;
            const now = Date.now();
            const elapsed = now - lastLiveReportTime;

            if (force || elapsed >= LIVE_REPORT_INTERVAL_MS) {
                if (liveReportTimerId) {
                    clearTimeout(liveReportTimerId);
                    liveReportTimerId = null;
                }
                flushLiveStatusReport();
            } else if (!liveReportTimerId) {
                liveReportTimerId = setTimeout(flushLiveStatusReport, LIVE_REPORT_INTERVAL_MS - elapsed);
            }
        }

        function startGame() {
            if (!window.quizData) {
                alert("퀴즈 데이터가 아직 로드되지 않았습니다.");
                return;
            }
            const gVal = parseInt(document.getElementById('live-grade')?.value, 10);
            const cVal = parseInt(document.getElementById('live-class')?.value, 10);
            const nVal = parseInt(document.getElementById('live-number')?.value, 10);
            const nameVal = (document.getElementById('live-name')?.value || '').trim();

            const isStudentMode = new URLSearchParams(window.location.search).getAll('quiz').length > 0;
            const hasFullId = gVal >= 1 && cVal >= 1 && nVal >= 1;

            if (isStudentMode && !hasFullId) {
                alert("학년, 반, 번호를 모두 입력한 뒤 게임을 시작해 주세요!");
                return;
            }
            if (hasFullId) {
                saveStudentProfile(gVal, cVal, nVal, nameVal);
            }

            const titleScreen = document.getElementById('title-screen');
            if (titleScreen) titleScreen.style.display = 'none';

            if (liveStudentProfile) {
                initTeacherGiftListener();
                reportLiveStatus('게임 시작', true);
            }
        }

        /** --- 도움말 모달 로직 --- */
        function openHelpModal() {
            const tutorialBox = document.getElementById('tutorial-box');
            const helpBody = document.getElementById('help-modal-body');
            if (tutorialBox && helpBody) {
                helpBody.innerHTML = tutorialBox.innerHTML;
                helpBody.querySelectorAll('details').forEach(d => d.open = true);
            }
            document.getElementById('help-modal').style.display = 'flex';
        }

        function closeHelpModal() {
            document.getElementById('help-modal').style.display = 'none';
        }

        /** --- 전체화면 전환 로직 --- */
        function toggleFullscreen() {
            const doc = document;
            const docEl = doc.documentElement;
            const isFs = doc.fullscreenElement || doc.webkitFullscreenElement;

            if (!isFs) {
                if (docEl.requestFullscreen) {
                    docEl.requestFullscreen().catch(() => {});
                } else if (docEl.webkitRequestFullscreen) {
                    docEl.webkitRequestFullscreen();
                } else {
                    alert("현재 브라우저에서는 전체화면 기능을 지원하지 않습니다.");
                }
            } else {
                if (doc.exitFullscreen) {
                    doc.exitFullscreen().catch(() => {});
                } else if (doc.webkitExitFullscreen) {
                    doc.webkitExitFullscreen();
                }
            }
        }

        function updateFullscreenBtn() {
            const btn = document.getElementById('fullscreen-btn');
            if (!btn) return;
            const isFs = document.fullscreenElement || document.webkitFullscreenElement;
            btn.innerHTML = isFs ? '<span class="hud-ico">↙</span><span class="hud-lbl">창모드</span>' : '<span class="hud-ico">⛶</span><span class="hud-lbl">전체화면</span>';
        }

        document.addEventListener('fullscreenchange', updateFullscreenBtn);
        document.addEventListener('webkitfullscreenchange', updateFullscreenBtn);

        /** --- 랭킹 시스템 UI 로직 --- */
        function getCurrentRankingPayload() {
            const maxLevel = Math.max(0, currentLevel, ...Array.from(unlockedLevels));
            const routeMaxLevels = {
                basic: unlockedRouteLevels.basic.size > 0 ? Math.max(...Array.from(unlockedRouteLevels.basic)) : 0,
                dongryul: unlockedRouteLevels.dongryul.size > 0 ? Math.max(...Array.from(unlockedRouteLevels.dongryul)) : 0,
                anime: unlockedRouteLevels.anime.size > 0 ? Math.max(...Array.from(unlockedRouteLevels.anime)) : 0,
                club: unlockedRouteLevels.club.size > 0 ? Math.max(...Array.from(unlockedRouteLevels.club)) : 0,
                club2: unlockedRouteLevels.club2.size > 0 ? Math.max(...Array.from(unlockedRouteLevels.club2)) : 0
            };
            if (currentLevel >= 11 && routeMaxLevels[currentRoute] !== undefined) {
                routeMaxLevels[currentRoute] = Math.max(routeMaxLevels[currentRoute], currentLevel);
            }
            let primaryRoute = 'common';
            let bestRouteLv = 0;
            ['basic', 'dongryul', 'anime', 'club', 'club2'].forEach(rk => {
                if (routeMaxLevels[rk] > bestRouteLv || (routeMaxLevels[rk] > 0 && routeMaxLevels[rk] === bestRouteLv && rk === currentRoute)) {
                    bestRouteLv = routeMaxLevels[rk];
                    primaryRoute = rk;
                }
            });
            return {
                maxLevel,
                route: primaryRoute,
                routeMaxLevels,
                enhanceCount: playerStats.enhanceCount,
                greatCount: playerStats.greatCount,
                successCount: playerStats.successCount,
                maintainCount: playerStats.maintainCount,
                failCount: playerStats.failCount,
                destroyCount: playerStats.destroyCount,
                rescueHelperCount: Number(playerStats.rescueHelperCount || 0),
                rescueQuizCount: Number(playerStats.rescueQuizCount || 0),
                rescueCoinCount: Number(playerStats.rescueCoinCount || 0),
                rescueCount: Number(playerStats.rescueHelperCount || 0) + Number(playerStats.rescueQuizCount || 0) + Number(playerStats.rescueCoinCount || 0),
                problemsSolved: playerStats.problemsSolved,
                quizTotalAnswered,
                quizTotalCorrect,
                quizAccuracy: quizTotalAnswered > 0 ? Math.round((quizTotalCorrect / quizTotalAnswered) * 1000) / 10 : null,
                freeGoldClicks: playerStats.freeGoldClicks,
                itemsUsed: playerStats.itemsUsed,
                totalGoldEarned: playerStats.totalGoldEarned,
                multiplier: Number(Math.max(1, sacrificedLevel / 10).toFixed(1)),
                version: GAME_VERSION
            };
        }

        function updateMyStatsPreview() {
            const s = getCurrentRankingPayload();
            const routeNames = { basic: '⚔️ 기본루트', dongryul: '✨ 동율루트', anime: '🎬 애니루트', club: '🎨 동아리루트A', club2: '🎨 동아리루트B', common: '🌱 공통구간' };
            const el = document.getElementById('rank-my-stats');
            if (el) {
                el.innerHTML = `<strong>내 현재 기록 (${s.version} · ${routeNames[s.route] || '🌱 공통구간'}):</strong> 최고 <strong>Lv.${s.maxLevel}</strong> | 강화 ${s.enhanceCount}회 (대성공 ${s.greatCount} / 성공 ${s.successCount} / 유지 ${s.maintainCount} / 실패 ${s.failCount} / 파괴 ${s.destroyCount} / 파괴 방어 ${s.rescueCount} [조력자 ${s.rescueHelperCount}·긴급퀴즈 ${s.rescueQuizCount}·동전 ${s.rescueCoinCount}]) | 푼 문제 ${s.problemsSolved}개 | 정답률 ${s.quizAccuracy !== null ? s.quizAccuracy.toFixed(1) + '%' : '-'} | 파견 클릭 ${s.freeGoldClicks}회 | 사용 아이템 ${s.itemsUsed}개 | 획득 총 골드 ${Number(s.totalGoldEarned ?? 0).toLocaleString(undefined, { maximumFractionDigits: 1 })}G | 배율 x${Number(s.multiplier ?? 1).toFixed(1)}`;
            }
        }

        function openRankingModal() {
            if (liveStudentProfile) {
                const gEl = document.getElementById('rank-grade');
                const cEl = document.getElementById('rank-class');
                const nEl = document.getElementById('rank-number');
                if (gEl && !gEl.value) gEl.value = liveStudentProfile.grade;
                if (cEl && !cEl.value) cEl.value = liveStudentProfile.classNum;
                if (nEl && !nEl.value) nEl.value = liveStudentProfile.number;
            }
            updateMyStatsPreview();
            document.getElementById('ranking-modal').style.display = 'flex';
            refreshRankings();
        }

        async function refreshRankings() {
            const tbody = document.getElementById('ranking-table-body');
            if (typeof window.loadFirebaseRankings !== 'function') {
                tbody.innerHTML = '<tr><td colspan="18" style="padding:20px; color:#c0392b;">Firebase 연결을 초기화하는 중입니다. 잠시 후 다시 시도하세요.</td></tr>';
                return;
            }
            tbody.innerHTML = '<tr><td colspan="18" style="padding:20px; color:#7f8c8d;">⏳ 랭킹 불러오는 중...</td></tr>';
            await window.loadFirebaseRankings();
        }

        async function handleRegisterRanking() {
            const grade = parseInt(document.getElementById('rank-grade').value, 10);
            const classNum = parseInt(document.getElementById('rank-class').value, 10);
            const number = parseInt(document.getElementById('rank-number').value, 10);

            if (!grade || !classNum || !number || grade < 1 || classNum < 1 || number < 1) {
                alert("학년, 반, 번호를 올바르게 입력해 주세요!");
                return;
            }
            if (typeof window.submitFirebaseRanking !== 'function') {
                alert("Firebase가 아직 준비되지 않았습니다.");
                return;
            }

            const btn = document.getElementById('btn-submit-rank');
            btn.disabled = true;
            btn.innerText = '등록 중...';
            try {
                await window.submitFirebaseRanking(grade, classNum, number, getCurrentRankingPayload());
                const isTeacher = (grade === 1206 && classNum === 1206 && number === 1206);
                const displayId = isTeacher ? '과학쌤' : `${grade}${classNum}${String(number).padStart(2, '0')}`;
                alert(`${displayId} 기록이 랭킹에 등록되었습니다!`);
                await refreshRankings();
            } catch (e) {
                alert("랭킹 등록 중 오류가 발생했습니다: " + e.message);
            } finally {
                btn.disabled = false;
                btn.innerText = '기록 등록';
            }
        }

        /** --- 개발자 모드 (비노출 / 관리자 전용) --- */
        const DEV_SECRET_CODE = '1206';
        let devAuthenticated = false;
        let devForceSuccess = false;
        let devTapCount = 0;
        let devTapTimer = null;

        function isStudentQrMode() {
            const params = new URLSearchParams(window.location.search);
            return Boolean(params.get('quiz'));
        }

        function handleDevSecretTap() {
            if (isStudentQrMode()) return;
            devTapCount++;
            if (devTapTimer) clearTimeout(devTapTimer);
            devTapTimer = setTimeout(() => { devTapCount = 0; }, 1800);
            if (devTapCount >= 5) {
                devTapCount = 0;
                requestDevMode();
            }
        }

        function requestDevMode() {
            if (devAuthenticated) {
                const panel = document.getElementById('dev-panel');
                const isOpen = panel && panel.style.display === 'block';
                toggleDevPanel(!isOpen);
                return;
            }
            const modal = document.getElementById('dev-auth-modal');
            const input = document.getElementById('dev-auth-input');
            if (modal && input) {
                input.value = '';
                modal.style.display = 'flex';
                setTimeout(() => input.focus(), 60);
            }
        }

        function closeDevAuth() {
            const modal = document.getElementById('dev-auth-modal');
            if (modal) modal.style.display = 'none';
        }

        function submitDevAuth() {
            const input = document.getElementById('dev-auth-input');
            if (!input) return;
            if (input.value.trim() === DEV_SECRET_CODE) {
                devAuthenticated = true;
                closeDevAuth();
                toggleDevPanel(true);
                addLog("🛠️ 개발자 모드가 활성화되었습니다.", "c-info");
            } else {
                input.value = '';
                input.placeholder = '코드 불일치';
                setTimeout(() => { input.placeholder = '••••'; }, 1000);
            }
        }

        function toggleDevPanel(show) {
            const panel = document.getElementById('dev-panel');
            if (!panel) return;
            panel.style.display = show ? 'block' : 'none';
            updateDevPanelUI();
        }

        function updateDevPanelUI() {
            const lvlEl = document.getElementById('dev-cur-lvl');
            if (lvlEl) lvlEl.innerText = currentLevel;
            const btn100 = document.getElementById('dev-btn-100');
            if (btn100) {
                btn100.innerText = `100% 성공: ${devForceSuccess ? 'ON' : 'OFF'}`;
                btn100.classList.toggle('dev-active', devForceSuccess);
            }
            const btnRoute = document.getElementById('dev-btn-route');
            if (btnRoute) {
                const rName = currentRoute === 'dongryul' ? '동율루트' : (currentRoute === 'anime' ? '애니루트' : (currentRoute === 'club' ? '동아리루트A' : (currentRoute === 'club2' ? '동아리루트B' : '기본루트')));
                btnRoute.innerText = `루트: ${rName}`;
                btnRoute.classList.toggle('dev-active', currentRoute !== 'basic');
            }
        }

        function devToggleRoute() {
            const order = ['basic', 'dongryul', 'anime', 'club', 'club2'];
            const nextIdx = (order.indexOf(currentRoute) + 1) % order.length;
            currentRoute = order[nextIdx];
            unlockSwordRecord(currentLevel, currentRoute);
            updateSwordShopUI();
            updateDispatchUI();
            updateDevPanelUI();
            const rName = currentRoute === 'dongryul' ? '동율루트' : (currentRoute === 'anime' ? '애니루트' : (currentRoute === 'club' ? '동아리루트A' : (currentRoute === 'club2' ? '동아리루트B' : '기본루트')));
            addLog(`🛠️ [DEV] 현재 루트를 [${rName}]로 전환했습니다.`, "c-info");
        }

        function devUnlockAllGates() {
            TIER_GATES.forEach(g => unlockedTiers.add(g.unlockLevel));
            getAllRequiredQuestions().forEach(q => solvedRequiredQs.add(q.q));
            if (totalCorrectAnswers < 10) totalCorrectAnswers = 10;
            animeRouteUnlocked = true;
            clubRouteUnlocked = true;
            club2RouteUnlocked = true;
            updateMultiplierUI();
            updateTierLockUI();
            addLog("🛠️ [DEV] 모든 필수 문제·구간 잠금 및 검 파견 기능을 해금했습니다.", "c-info");
        }

        function devUnlockAllDict() {
            for (let i = 0; i <= 40; i++) unlockedLevels.add(i);
            for (let i = 11; i <= 40; i++) {
                unlockedRouteLevels.basic.add(i);
                unlockedRouteLevels.dongryul.add(i);
                unlockedRouteLevels.anime.add(i);
            }
            updateSwordShopUI();
            addLog("🛠️ [DEV] 검 도감(공통 + 기본/동율/애니루트 전체)을 모두 해금했습니다.", "c-info");
        }

        function devSetLevel(lvl) {
            if (!Number.isFinite(lvl)) return;
            currentLevel = Math.max(0, Math.min(40, Math.floor(lvl)));
            unlockSwordRecord(currentLevel, currentRoute);
            syncItemAvailability(true);
            updateProbUI();
            updateTierLockUI();
            updateSwordShopUI();
            updateDevPanelUI();
            addLog(`🛠️ [DEV] 검 레벨을 Lv.${currentLevel} (${getSwordName(currentLevel, currentRoute)})로 이동했습니다.`, "c-info");
        }

        function devAddGold(amount) {
            addGold(amount);
            updateGoldUI();
            addLog(`🛠️ [DEV] +${amount.toLocaleString()}G 지급됨.`, "c-info");
        }

        function devGiveItems(qty) {
            items.success += qty;
            items.fail += qty;
            items.protect += qty;
            items.downgrade += qty;
            updateItemUI();
            addLog(`🛠️ [DEV] 모든 아이템 +${qty}개 지급됨.`, "c-info");
        }

        function devToggleForceSuccess() {
            devForceSuccess = !devForceSuccess;
            updateDevPanelUI();
            addLog(`🛠️ [DEV] 강화 100% 성공 모드: ${devForceSuccess ? 'ON' : 'OFF'}`, "c-info");
        }

        function devTriggerFever() {
            isFever = true;
            feverTime = 5000;
            isAnimating = false;
            btnEnhance.disabled = false;
            updateProbUI();
            addLog("🛠️ [DEV] 피버 타임 즉시 발동! (5초)", "c-s");
        }

        function devTestHelperRescue() {
            if (isAnimating) return;
            if (currentLevel < 1) devSetLevel(15);
            isAnimating = true;
            btnEnhance.disabled = true;
            hitEffectResult = 'RESCUE_HELPER';
            targetLevel = currentLevel;
            hammerState = 'HIT';
            hitEffectTime = 500;
            wasSuspense = false;
            resolveResult();
        }

        function devTestRescueQuiz() {
            if (isAnimating) return;
            if (currentLevel < 1) devSetLevel(15);
            isAnimating = true;
            btnEnhance.disabled = true;
            hitEffectResult = 'RESCUE_QUIZ';
            targetLevel = currentLevel;
            resolveResult();
        }

        function devTestRescueCoin() {
            if (isAnimating) return;
            if (currentLevel < 1) devSetLevel(15);
            isAnimating = true;
            btnEnhance.disabled = true;
            hitEffectResult = 'RESCUE_COIN';
            targetLevel = currentLevel;
            resolveResult();
        }

        function devApplyStreakBuffs() {
            quizStreak = 15;
            activeBuffs.fail_reduce = 3;
            activeBuffs.success = 3;
            updateProbUI();
            addLog("🛠️ [DEV] 연속 정답 버프(실패 -10%, 성공 +10% · 각 강화 3회, 중첩 불가) 적용됨.", "c-s");
        }

        function devQuickSetup() {
            const titleScreen = document.getElementById('title-screen');
            if (titleScreen) titleScreen.style.display = 'none';
            devUnlockAllGates();
            devUnlockAllDict();
            devAddGold(100000);
            devGiveItems(99);
            updateDevPanelUI();
        }

        function devResetGame() {
            stopRescueQuizTimer();
            isRescueQuiz = false;
            rescueQuizResolved = false;
            rescueQuizSubmitted = false;
            hammerState = 'IDLE';
            enhanceChargeElapsed = 0;
            isAnimating = false;
            rescueAnimElapsed = 0;
            rescueCracks = [];
            rescueSparkles = [];
            rescueShards = [];
            closeRescueHelperModal();
            closeRescueCoinModal(true);
            currentLevel = 0;
            gold = 0;
            inventory = [null, null, null];
            dispatchedSword = null;
            dispatchElapsedMs = 0;
            offeredInvIdx = null;
            isOfferingMode = false;
            currentRoute = 'basic';
            animeRouteUnlocked = false;
            clubRouteUnlocked = false;
            club2RouteUnlocked = false;
            unlockedLevels = new Set([0]);
            unlockedRouteLevels = { basic: new Set(), dongryul: new Set(), anime: new Set(), club: new Set(), club2: new Set() };
            sacrificedLevel = 0;
            totalCorrectAnswers = 0;
            quizTotalAnswered = 0;
            quizTotalCorrect = 0;
            clearWrongRevealTimer();
            unlockedTiers = new Set();
            solvedRequiredQs = new Set();
            items = { success: 3, fail: 3, protect: 3, downgrade: 3 };
            activeItems = { success: false, fail: false, protect: false, downgrade: false };
            playerStats = {
                enhanceCount: 0,
                greatCount: 0,
                successCount: 0,
                maintainCount: 0,
                failCount: 0,
                destroyCount: 0,
                rescueCount: 0,
                rescueHelperCount: 0,
                rescueQuizCount: 0,
                rescueCoinCount: 0,
                problemsSolved: 0,
                freeGoldClicks: 0,
                itemsUsed: 0,
                totalGoldEarned: 0
            };
            quizStreak = 0;
            activeBuffs = { success: 0, fail_reduce: 0 };
            maintainStreak = 0;
            isFever = false;
            feverTime = 0;
            devForceSuccess = false;
            updateGoldUI();
            updateItemUI();
            updateProbUI();
            updateInventoryUI();
            updateMultiplierUI();
            updateTierLockUI();
            clearLocalGameState();
            updateSwordShopUI();
            updateDevPanelUI();
            addLog("🛠️ [DEV] 게임 상태와 자동 저장 기록을 초기 상태로 되돌렸습니다.", "c-f");
        }

        let devProbTab = 'base';

        function calcProbForLevel(level, opts = {}) {
            let baseS = 100, baseG = 0, baseM = 0, baseF = 0, baseD = 0;
            if (level <= 5) { baseG = 20; baseS = 70; baseM = 10; baseF = 0; baseD = 0; }
            else if (level <= 10) { baseG = 10; baseS = 60; baseM = 15; baseF = 15; baseD = 0; }
            else if (level <= 15) { baseG = 7; baseS = 52; baseM = 25; baseF = 15; baseD = 1; }
            else if (level <= 20) { baseG = 5; baseS = 45; baseM = 30; baseF = 15; baseD = 5; }
            else if (level <= 25) { baseG = 5; baseS = 40; baseM = 30; baseF = 20; baseD = 5; }
            else if (level <= 29) { baseG = 1; baseS = 35; baseM = 30; baseF = 24; baseD = 10; }
            else if (level <= 35) { baseG = 0; baseS = 25; baseM = 5; baseF = 40; baseD = 30; }
            else { baseG = 0; baseS = 20; baseM = 0; baseF = 40; baseD = 40; }

            if (opts.success) {
                baseS += 10;
                if (baseF >= 5) baseF -= 5;
                if (baseD >= 5) baseD -= 5;
            }
            if (opts.fail) {
                if (baseF >= 10) { baseF -= 10; baseM += 10; }
                else { baseM += baseF; baseF = 0; }
            }
            if (opts.protect && level < 36) {
                baseM += baseD;
                baseD = 0;
            }
            if (opts.buffSuccess) {
                baseS += 10;
                if (baseF >= 5) baseF -= 5;
                if (baseD >= 5) baseD -= 5;
            }
            if (opts.buffFail) {
                if (baseF >= 10) { baseF -= 10; baseM += 10; }
                else { baseM += baseF; baseF = 0; }
            }
            const offerLvl = Math.max(0, Math.min(39, Number(opts.offerLevel) || 0));
            if (offerLvl > 0) {
                const offerBonus = offerLvl / 4;
                baseS += offerBonus;
                const fDrop = Math.min(baseF, offerBonus);
                baseF -= fDrop;
                const rem = offerBonus - fDrop;
                if (rem > 0) {
                    const mDrop = Math.min(baseM, rem);
                    baseM -= mDrop;
                }
            }

            const total = baseS + baseG + baseM + baseF + baseD;
            return {
                great: (baseG / total) * 100,
                success: (baseS / total) * 100,
                maintain: (baseM / total) * 100,
                fail: (baseF / total) * 100,
                destroy: (baseD / total) * 100
            };
        }

        function openDevProbModal(tab = 'base') {
            const modal = document.getElementById('dev-prob-modal');
            if (!modal) return;
            modal.style.display = 'flex';
            switchDevProbTab(tab);
        }

        function closeDevProbModal() {
            const modal = document.getElementById('dev-prob-modal');
            if (modal) modal.style.display = 'none';
        }

        function switchDevProbTab(tab) {
            devProbTab = tab === 'item' ? 'item' : 'base';
            const btnBase = document.getElementById('dev-prob-tab-base');
            const btnItem = document.getElementById('dev-prob-tab-item');
            const ctrl = document.getElementById('dev-prob-item-controls');
            if (btnBase) btnBase.classList.toggle('dev-primary', devProbTab === 'base');
            if (btnItem) btnItem.classList.toggle('dev-primary', devProbTab === 'item');
            if (ctrl) ctrl.style.display = devProbTab === 'item' ? 'block' : 'none';
            renderDevProbTable();
        }

        function setDevProbPreset(preset) {
            const elS = document.getElementById('dp-opt-success');
            const elF = document.getElementById('dp-opt-fail');
            const elP = document.getElementById('dp-opt-protect');
            const elBF = document.getElementById('dp-opt-buff-fail');
            const elBS = document.getElementById('dp-opt-buff-success');
            const elO = document.getElementById('dp-opt-offer');
            if (preset === 'clear') {
                elS.checked = false; elF.checked = false; elP.checked = false;
                elBF.checked = false; elBS.checked = false; elO.value = 0;
            } else if (preset === 'potions') {
                elS.checked = true; elF.checked = true; elP.checked = false;
                elBF.checked = false; elBS.checked = false; elO.value = 0;
            } else if (preset === 'full') {
                elS.checked = true; elF.checked = true; elP.checked = true;
                elBF.checked = false; elBS.checked = false; elO.value = 0;
            } else if (preset === 'current') {
                elS.checked = Boolean(activeItems.success);
                elF.checked = Boolean(activeItems.fail);
                elP.checked = Boolean(activeItems.protect);
                elBF.checked = activeBuffs.fail_reduce > 0;
                elBS.checked = activeBuffs.success > 0;
                elO.value = (offeredInvIdx !== null && inventory[offeredInvIdx] !== null) ? getInvLevel(inventory[offeredInvIdx]) : 0;
            }
            renderDevProbTable();
        }

        function renderDevProbTable() {
            const tbody = document.getElementById('dev-prob-tbody');
            const noteEl = document.getElementById('dev-prob-note');
            if (!tbody) return;

            const tiers = [
                { label: '0 ~ 5강', sample: 0, cost: '50G' },
                { label: '6 ~ 10강', sample: 6, cost: '50G' },
                { label: '11 ~ 15강', sample: 11, cost: '100G' },
                { label: '16 ~ 20강', sample: 16, cost: '100G' },
                { label: '21 ~ 25강', sample: 21, cost: '200G' },
                { label: '26 ~ 29강', sample: 26, cost: '200G' },
                { label: '30강', sample: 30, cost: '200G' },
                { label: '31 ~ 35강', sample: 31, cost: '500G' },
                { label: '36 ~ 39강', sample: 36, cost: '500G' }
            ];

            const opts = devProbTab === 'item' ? {
                success: document.getElementById('dp-opt-success')?.checked,
                fail: document.getElementById('dp-opt-fail')?.checked,
                protect: document.getElementById('dp-opt-protect')?.checked,
                buffFail: document.getElementById('dp-opt-buff-fail')?.checked,
                buffSuccess: document.getElementById('dp-opt-buff-success')?.checked,
                offerLevel: document.getElementById('dp-opt-offer')?.value
            } : {};

            tbody.innerHTML = tiers.map(t => {
                const p = calcProbForLevel(t.sample, opts);
                return `<tr>
                    <td style="font-weight:bold; color:#f8fafc;">${t.label}</td>
                    <td style="color:#facc15;">${t.cost}</td>
                    <td style="color:#4ade80; font-weight:bold;">${p.great.toFixed(1)}%</td>
                    <td style="color:#38bdf8; font-weight:bold;">${p.success.toFixed(1)}%</td>
                    <td style="color:#cbd5e1;">${p.maintain.toFixed(1)}%</td>
                    <td style="color:#fbbf24;">${p.fail.toFixed(1)}%</td>
                    <td style="color:#f87171; font-weight:bold;">${p.destroy.toFixed(1)}%</td>
                </tr>`;
            }).join('');

            if (noteEl) {
                noteEl.innerHTML = devProbTab === 'item'
                    ? '• <strong>장비 파괴 보호권</strong>은 35강까지만 적용되며, 36강 이상에서는 파괴 확률이 그대로 유지됩니다.<br>• <strong>파괴 완화권</strong>은 확률을 바꾸지 않으며, 15강 이상에서 파괴 발생 시 소멸 대신 -10단계로 하락합니다.'
                    : '• 아이템 및 퀴즈 연속 정답 버프 미적용 기준 기본 강화 확률표입니다.';
            }
        }

        // 새로고침 / 페이지 이탈 시 경고 창 (실수 리셋 방지)
        window.addEventListener('beforeunload', (e) => {
            const titleScreen = document.getElementById('title-screen');
            const isPlaying = titleScreen && titleScreen.style.display === 'none';
            const hasProgress = currentLevel > 0 || gold > 0 || playerStats.problemsSolved > 0 || playerStats.enhanceCount > 0;
            if (isPlaying || hasProgress) {
                triggerAutoSave(true);
                e.preventDefault();
                e.returnValue = '';
            }
        });

        // Initialize
        window.onload = function() {
            const vBadge = document.getElementById('version-badge');
            if (vBadge) vBadge.innerText = GAME_VERSION;
            initTheme();
        updateWrongNoteUI();
        loadSavedStudentProfile();
        initQuizSelector();
            updateGoldUI();
            updateItemUI();
            updateProbUI();
            updateInventoryUI();
            updateMultiplierUI();
            updateTierLockUI();
            updateSwordShopUI();
            updateDispatchUI();
            requestAnimationFrame(gameLoop);
            addLog("⚔️ 검강화게임에 오신 것을 환영합니다! 0단계 필수 문제를 풀고 강화를 시작해 보세요.", "c-info");
        };
