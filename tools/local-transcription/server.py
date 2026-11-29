"""Loopback-only Iskra processing companion. It never receives any Supabase credential."""
import json
import os
import plistlib
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import threading
import uuid
import time
import tempfile
import fcntl
import hashlib
import io
import re
import signal
import wave
import zipfile

from flask import Flask, abort, jsonify, request
from link_video import fetch, downloaded, LIMIT, DownloadUnavailable
from media_tools import FFMPEG
import job_store
import asr_config
import vad_segment
from job_control import supervise
from slide_chapters import region_box
import capacity

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = LIMIT + 1024 * 1024
ROOT = Path(__file__).resolve().parent
HOME = Path(os.environ.get('ISKRA_TRANSCRIPTION_HOME', str(Path.home() / 'Library/Application Support/Iskra/transcription')))
HOME.mkdir(mode=0o700, parents=True, exist_ok=True)
PRODUCTION_ORIGINS = frozenset({
    'https://iskra-study.ru',
    'https://edu-study-app.vercel.app',
})
DEV_ORIGIN = os.environ.get('ISKRA_APP_ORIGIN')
UPDATE_URL = 'https://iskra-study.ru'
ALLOWED_ORIGINS = PRODUCTION_ORIGINS | ({DEV_ORIGIN} if DEV_ORIGIN else set())
# Re-entrancy guard INSIDE a worker process only (job_worker.py → run_pipeline).
# It is process-local; server-side concurrency is handled by the queue below.
gate = threading.Lock()
# Адаптивная очередь. Задание всегда принимается и встаёт в `pending`;
# диспетчер запускает его, когда машина тянет (см. capacity.can_start).
# `running` — множество идущих заданий; обе структуры под `queue_cv`.
QUEUE_CONFIG = capacity.load_config()
pending = []            # jids ждущих очереди, в порядке приёма (FIFO)
running = set()         # jids, которые сейчас обрабатываются
queue_cv = threading.Condition()
updating = threading.Event()  # идёт самообновление — новых заданий не запускаем
JOBS = HOME / 'jobs'
JOBS.mkdir(mode=0o700, exist_ok=True)
# Голоса: модели разделения и запомненные отпечатки. Отпечатки — биометрия,
# поэтому живут только здесь, в папке модуля, и отдельно для каждого
# подключённого профиля; в урок попадают одни имена.
VOICE_MODELS = HOME / 'voice-models'
def voice_memory(token): return HOME / f"voices-{hashlib.sha256(token.encode()).hexdigest()[:16]}.json"
jobs = job_store.load(JOBS)
job_mutex = threading.RLock()
last_activity = time.monotonic()
IDLE_STOP_SECONDS = 30 * 60

def is_code(name):
    return (name.endswith(('.py','.swift')) or name=='start.command') and not name.startswith('test_')

def fingerprint(files):
    """Отпечаток кода модуля — тот же, что считает scripts/buildTranscriptionModule.mjs."""
    h=hashlib.sha256()
    for name in sorted(n for n in files if is_code(n)):
        h.update(name.encode()+b'\0'); h.update(files[name]); h.update(b'\0')
    return h.hexdigest()[:12]

def module_version(root=ROOT):
    """Страница Искры сравнивает отпечаток с версией архива на сайте и обновляет модуль."""
    return fingerprint({p.name: p.read_bytes() for p in root.iterdir() if p.is_file() and is_code(p.name)})
VERSION = module_version()
# Large speech/topic models are prepared by the first real transcription only.
from model_cache import MODEL_SPECS, ensure_model, ensure_asr_assets

def prepare_voice_models():
    """Optional setup runs alongside the server. Jobs can proceed without it."""
    models = (
        ('speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2',
         Path('sherpa-onnx-pyannote-segmentation-3-0/model.onnx')),
        ('speaker-recongition-models/wespeaker_en_voxceleb_resnet34.onnx',
         Path('wespeaker_resnet34.onnx')),
    )
    try:
        if subprocess.run([sys.executable, '-c', 'import sherpa_onnx'],
                          capture_output=True, timeout=20).returncode:
            subprocess.run([sys.executable, '-m', 'pip', 'install', '--only-binary=:all:',
                            '--timeout', '15', '--retries', '1', '-q', 'sherpa-onnx'],
                           check=True, timeout=240)
        VOICE_MODELS.mkdir(exist_ok=True)
        for asset, name in models:
            target = VOICE_MODELS / name
            if target.is_file():
                continue
            with tempfile.TemporaryDirectory(dir=VOICE_MODELS) as directory:
                staging = Path(directory)
                download = staging / 'download'
                subprocess.run(['/usr/bin/curl', '-fsSL', '--max-time', '120', '-o', str(download),
                                'https://github.com/k2-fsa/sherpa-onnx/releases/download/' + asset],
                               check=True, timeout=125)
                if asset.endswith('.tar.bz2'):
                    subprocess.run(['/usr/bin/tar', '-xjf', str(download), '-C', directory, str(name)],
                                   check=True, timeout=15)
                    download = staging / name
                target.parent.mkdir(exist_ok=True)
                download.replace(target)
    except (OSError, subprocess.SubprocessError) as error:
        print(f'Разделение голосов пока недоступно: {error}', flush=True)


def ensure_models(stage):
    """Download heavy weights on demand, never when the local service starts."""
    for repo, kind in MODEL_SPECS:
        ensure_model(repo, kind, stage)
# Уровень Б — материал для дообучения распознавания. Только по включённому
# учителем переключателю и только здесь, на Mac: звук записи (сжатый) и
# отрывки реплик, которые учитель исправил, с правильным текстом. В Искру и
# куда-либо ещё не отправляется. Звук без исправлений живёт TRAINING_DAYS дней.
TRAINING = HOME / 'training'
TRAINING_DAYS = 60
def training_audio(jid): return TRAINING / 'audio' / f'{jid}.ogg'

@app.before_request
def verify():
    if request.host != '127.0.0.1:18764' or request.headers.get('Origin') not in ALLOWED_ORIGINS:
        abort(403)
    if request.method == 'OPTIONS':
        return '', 204
    if request.headers.get('X-Iskra-Module') != 'transcription-v1':
        abort(403)
    global last_activity
    last_activity=time.monotonic()

@app.after_request
def cors(response):
    origin = request.headers.get('Origin')
    if origin in ALLOWED_ORIGINS:
        response.headers.update({'Access-Control-Allow-Origin': origin,
            'Access-Control-Allow-Methods':'GET, POST, DELETE, OPTIONS',
            'Access-Control-Allow-Headers':'Content-Type, X-Iskra-Module, Authorization',
            'Access-Control-Allow-Private-Network':'true','Cache-Control':'no-store'})
    return response

def device():
    token = request.headers.get('Authorization', '').removeprefix('Bearer ')
    if len(token)!=64 or any(c not in '0123456789abcdef' for c in token) or not (HOME/token).is_file():
        abort(403)
    return token

@app.get('/version')
def version():
    # Без токена: версия не секрет, а подсказать «обновите модуль» нужно и
    # до подключения компьютера.
    # update — модуль умеет обновляться сам (POST /update).
    # app — версия приложения «Искра — расшифровка», в котором лежит модуль:
    # по ней сайт предлагает поставить новое приложение. Самообновление кода
    # доносит этот ответ и до старых приложений, которые сами не обновляются.
    return jsonify(version=VERSION, update=True, cancel=True, slideChapters=True, customRegion=True, queue=True, app=app_version())

def app_version():
    ffmpeg=os.environ.get('ISKRA_FFMPEG')
    if os.environ.get('ISKRA_PACKAGED_MODULE')!='1' or not ffmpeg: return None
    try:
        with open(Path(ffmpeg).parents[2]/'Info.plist','rb') as f: value=plistlib.load(f).get('CFBundleShortVersionString')
    except (OSError, ValueError, plistlib.InvalidFileException): return None
    return value if isinstance(value,str) and re.fullmatch(r'\d+(\.\d+){0,3}',value) else None

UPDATE_NAME = re.compile(r'[A-Za-z0-9_][A-Za-z0-9_.-]*')
# Исполняемые файлы архива не переносятся при самообновлении: подписанный ffmpeg
# установленного приложения остаётся в bundle. В отпечаток они не входят.
BINARIES = {'ffmpeg', 'ffprobe'}

def install(data, expected):
    """Разложить архив с сайта поверх папки модуля. Сначала всё проверить, потом писать."""
    files={}
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        for info in archive.infolist():
            name=info.filename.removeprefix('Iskra/')
            if info.is_dir() or name==info.filename: continue
            limit=200*1024**2 if name in BINARIES else 8*1024**2
            if not UPDATE_NAME.fullmatch(name) or info.file_size>limit: raise ValueError('В архиве лишний файл: '+info.filename)
            files[name]=archive.read(info)
    if 'server.py' not in files or 'start.command' not in files: raise ValueError('Архив модуля неполный.')
    version=fingerprint(files)
    if expected and version!=expected: raise ValueError('На сайте уже другая версия. Обновите страницу.')
    for name,body in files.items():
        if name in BINARIES: continue
        tmp=ROOT/('.'+name+'.new')
        tmp.write_bytes(body)
        tmp.chmod(0o755 if name=='start.command' or name in BINARIES else 0o644)
        os.replace(tmp, ROOT/name)
    # Код, которого в новой версии нет, иначе отпечаток навсегда разойдётся с сайтом.
    for p in ROOT.iterdir():
        if p.is_file() and is_code(p.name) and p.name not in files: p.unlink()
    return version

def restart():
    # start.command заново: зависимости докачаются, если новой версии нужны.
    # Werkzeug marks the listening socket inheritable for its development reloader.
    # We start a fresh server, so release the old listener on exec.
    listen_fd = os.environ.pop('WERKZEUG_SERVER_FD', None)
    if listen_fd is not None:
        os.set_inheritable(int(listen_fd), False)
    os.execv('/bin/zsh', ['/bin/zsh', str(ROOT/'start.command')])

@app.post('/update')
def update():
    """Обновиться с сайта Искры без ZIP в «Загрузках»: файлы скачивает сам модуль
    (curl), поэтому macOS не помечает их «из интернета» и не просит разрешения."""
    device()
    expected=str((request.get_json(silent=True) or {}).get('version',''))[:12]
    with queue_cv:
        if running: return jsonify(error='Модуль занят расшифровкой. Обновится, когда она закончится.'),409
        # Встаём на паузу: диспетчер не берёт новых, пока перезапускаемся.
        # Задания, пришедшие в очередь за эти полсекунды, подхватит resume_jobs
        # после рестарта.
        updating.set()
    try:
        got=subprocess.run(['curl','-fsSL','--max-time','120',UPDATE_URL+'/downloads/iskra-transcription-mac.zip'],capture_output=True)
        if got.returncode: raise ValueError('Не удалось скачать обновление. Проверьте интернет.')
        version=install(got.stdout, expected)
    except (ValueError, zipfile.BadZipFile) as error:
        updating.clear()
        with queue_cv: queue_cv.notify_all()
        return jsonify(error=str(error) if isinstance(error, ValueError) else 'Архив обновления повреждён.'),502
    print(f'Модуль обновлён до {version}, перезапускаемся…', flush=True)
    # Паузу не снимаем: новых заданий до перезапуска не будет.
    threading.Timer(0.5, restart).start()
    return jsonify(version=version),202

@app.post('/connect')
def connect():
    token=secrets.token_hex(32)
    (HOME/token).touch(mode=0o600)
    return jsonify(token=token)

@app.delete('/connect')
def disconnect():
    (HOME/device()).unlink(missing_ok=True)
    return '',204

def process(job, folder, link):
    """The HTTP process only supervises; all expensive work is cancellable."""
    last_heartbeat = 0.0
    def observe():
        nonlocal last_heartbeat
        try:
            state = json.loads((folder / 'job.json').read_text())['state']
        except (OSError, ValueError, KeyError): return
        with job_mutex:
            if (folder / '.cancel').exists():
                state = {**state, 'stage': 'Останавливаем обработку', 'cancelling': True, 'done': False}
            job['state'] = state
        if time.monotonic() - last_heartbeat >= 30:
            last_heartbeat = time.monotonic()
            try:
                detail = json.loads((folder / 'progress.json').read_text())
                age = round(time.time() - detail.get('updatedAt', time.time()))
                detail = {k: detail.get(k) for k in ('phase', 'current', 'total')}
            except (OSError, ValueError): detail, age = {}, None
            print(f'Job {job["id"]}: worker running, stage={state["stage"]}, progress={detail}, progress_age={age}s', flush=True)
    try:
        supervise(folder, [sys.executable, str(ROOT / 'job_worker.py'), job['id']], observe)
        observe()
        with job_mutex:
            if (folder / '.cancel').exists():
                job['state'] = {'stage': 'Расшифровка отменена', 'cancelled': True}
            elif not job['state'].get('done') and not job['state'].get('error'):
                job['state'] = {'stage': 'Обработчик завершился неожиданно. Повторите расшифровку.', 'error': True}
            job_store.save(folder, job)
    except Exception as exc:
        print(f'Job supervisor {job["id"]}: {exc}', flush=True)
        job['state'] = {'stage': 'Не удалось запустить обработчик.', 'error': True}
        job_store.save(folder, job)
    finally:
        if job['state'].get('cancelled'):
            for artifact in folder.iterdir():
                if artifact.name not in ('job.json', '.worker.lock', '.cancel'):
                    if artifact.is_dir(): shutil.rmtree(artifact)
                    else: artifact.unlink(missing_ok=True)


def run_job(jid):
    """Один супервизор на задание. Снимает его с `running` по завершении и будит
    диспетчер — чтобы тот запустил следующее из очереди."""
    job = jobs.get(jid)
    if job is None: return
    with queue_cv: running.add(jid)
    try:
        process(job, JOBS / jid, job.get('link', ''))
    finally:
        with queue_cv:
            running.discard(jid)
            queue_cv.notify_all()


def slides_job(jid):
    job = jobs.get(jid)
    return bool(job) and job.get('mode') == 'slides'


def dispatcher():
    """Пока в очереди есть задания и машина тянет — запускает следующее
    параллельно; иначе ждёт и перепроверяет ёмкость."""
    while True:
        started = None
        # Замеряем ёмкость вне замка, чтобы vm_stat не держал очередь.
        avail = capacity.available_ram_gb()
        load = capacity.load_per_core()
        with queue_cv:
            if pending and not updating.is_set() and capacity.can_start(
                    len(running), avail, load, QUEUE_CONFIG):
                started = capacity.pick_next(pending, running, slides_job)
                if started is not None:
                    pending.remove(started)
                    running.add(started)  # резервируем слот до старта потока
            if started is None:
                queue_cv.wait(timeout=QUEUE_CONFIG.poll_sec)
        if started is not None:
            threading.Thread(target=run_job, args=(started,), daemon=True).start()
            # Дать памяти задания «проявиться» до следующего решения.
            time.sleep(QUEUE_CONFIG.warmup_sec)


def enqueue(jid):
    with queue_cv:
        if jid not in pending and jid not in running:
            pending.append(jid)
        queue_cv.notify_all()


AUDIO_FORMATS='mov,matroska,webm,avi,mpeg,mpegts,asf,flv,ogg,wav,mp3,aac,flac'

def _ffmpeg_segments(source, folder, worker_lock, whitelist):
    """Прежняя резка: ровно по 90 с (ffmpeg segment)."""
    args=[FFMPEG,'-nostdin','-v','error']
    if whitelist: args+=['-protocol_whitelist','file,pipe','-format_whitelist',AUDIO_FORMATS]
    args+=['-i',str(source),'-map','0:a:0','-vn','-ac','1','-ar','16000','-f','segment','-segment_time','90','-reset_timestamps','1',str(folder/'audio-%05d.wav')]
    return subprocess.run(args,capture_output=True,pass_fds=(worker_lock.fileno(),)).returncode

def _vad_segments(source, folder, worker_lock, whitelist):
    """Декодируем всё в один wav и режем по паузам (Silero VAD). True — получилось.
    Куски остаются подряд и покрывают всю запись — инвариант конвейера цел."""
    full=folder/'.full.wav'
    args=[FFMPEG,'-nostdin','-v','error']
    if whitelist: args+=['-protocol_whitelist','file,pipe','-format_whitelist',AUDIO_FORMATS]
    args+=['-i',str(source),'-map','0:a:0','-vn','-ac','1','-ar','16000','-f','wav',str(full)]
    try:
        if subprocess.run(args,capture_output=True,pass_fds=(worker_lock.fileno(),)).returncode:
            return False
        with wave.open(str(full)) as f: dur=f.getnframes()/f.getframerate()
        speech=vad_segment.speech_segments(full, asr_config.silero_path(), max_speech=90.0)
        if speech is None: return False
        cuts=vad_segment.plan_cuts(speech, dur, chunk_max=90.0, min_chunk=20.0)
        vad_segment.slice_wav(full, cuts, folder)
        return bool(sorted(folder.glob('audio-*.wav')))
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        print(f'VAD-резка не удалась: {type(error).__name__}: {error}',flush=True)
        return False
    finally:
        full.unlink(missing_ok=True)

def segment_audio(source, folder, worker_lock, whitelist=True):
    """Нарезать звук на audio-*.wav. По флагу ISKRA_VAD_SEGMENT — по паузам (VAD),
    иначе — как раньше, по 90 с. VAD не вышел → тихо откатываемся на 90 с."""
    for old in folder.glob('audio-*.wav'): old.unlink()
    if asr_config.vad_segment_enabled():
        if _vad_segments(source, folder, worker_lock, whitelist):
            print('Звук нарезан по паузам (VAD).',flush=True); return
        for old in folder.glob('audio-*.wav'): old.unlink()  # на всякий случай — частичная нарезка
        print('Режем по 90 с (VAD недоступен).',flush=True)
    if _ffmpeg_segments(source, folder, worker_lock, whitelist):
        raise ValueError('Не удалось прочитать звук. Проверьте файл или ссылку.')


def run_pipeline(job,folder,link):
    worker_lock = open(folder / '.worker.lock', 'a')
    fcntl.flock(worker_lock, fcntl.LOCK_EX)
    def stage(label,**fields):
        job['state']={'stage':label,'stageStartedAt':time.time(),**fields}
        print(f'Job {job["id"]}: {label}', flush=True)
        job_store.save(folder, job)
    try:
        source=folder/'input'
        if link and 'download' not in job['completed']:
            while True:
                try:
                    stage('Скачиваем видео')
                    fetch(link,folder)
                    job['completed'].append('download')
                    job_store.save(folder, job)
                    break
                except DownloadUnavailable:
                    stage('Загрузка на паузе: ждём интернет. Повторим автоматически.', paused=True)
                    time.sleep(15)
        if job.get('mode') == 'slides':
            stage('Читаем слайды')
            result = subprocess.run([sys.executable, str(ROOT/'slide_chapters.py'), str(source), str(folder), job['titleRegion']],
                                    pass_fds=(worker_lock.fileno(),))
            if result.returncode:
                error = folder/'slide-error.txt'
                raise ValueError(error.read_text() if error.exists() else 'Не удалось прочитать заголовки слайдов.')
            stats_file = folder/'slide-stats.json'
            try: stats = json.loads(stats_file.read_text()) if stats_file.exists() else None
            except ValueError: stats = None
            stage('Готово', mode='slides', chapters=json.loads((folder/'chapters.json').read_text()), done=True,
                  **({'slideStats': stats} if stats else {}))
            return
        # Движок задания (из UI) перекрывает env; пусто → env/дефолт.
        asr_engine_choice = job.get('engine') or asr_config.engine()
        # Модели ускорения (GigaAM / Silero VAD) — только если включено; best-effort,
        # задание не падает, если не скачались.
        ensure_asr_assets(asr_engine_choice, asr_config.vad_segment_enabled())
        stage('Готовим звуковую дорожку')
        if 'audio' not in job['completed']:
            segment_audio(source, folder, worker_lock, whitelist=True)
            job['completed'].append('audio')
            job_store.save(folder, job)
        if job.get('training') and not training_audio(job['id']).exists():
            # Сжатая копия звука переживёт уборку папки задания: из неё потом
            # вырезаются исправленные учителем реплики. ~7 МБ на час записи.
            training_audio(job['id']).parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            subprocess.run([FFMPEG,'-nostdin','-v','error','-y','-protocol_whitelist','file,pipe','-i',str(source),'-map','0:a:0','-vn','-ac','1','-ar','16000','-c:a','libopus','-b:a','16k',str(training_audio(job['id']))],
                           capture_output=True,pass_fds=(worker_lock.fileno(),))
        ensure_models(stage)
        env=dict(os.environ,HF_HUB_OFFLINE='1',TOKENIZERS_PARALLELISM='false')
        if job.get('engine'): env['ISKRA_ASR_ENGINE']=job['engine']
        if job.get('tracks') and 'recognize.py' not in job['completed']:
            stage('Распознаём речь')
            recognize_tracks(job,folder,env,worker_lock)
            job['completed'].append('recognize.py')
            job_store.save(folder, job)
        for label,script,args in [('Распознаём речь','recognize.py',[folder]),('Разделяем голоса','diarize.py',[folder,VOICE_MODELS,voice_memory(job['owner'])]),('Ищем паузы','silence.py',[folder,source]),('Читаем слайды','slides.py',[source,folder/'slides.json']),('Собираем главы','topics.py',[folder])]:
            if script in job['completed']: continue
            # С дорожками голоса уже известны — угадывать нечего.
            if script=='diarize.py' and job.get('tracks'): continue
            stage(label)
            python=os.environ.get('ISKRA_WHISPER_PYTHON',sys.executable) if script in ('recognize.py','silence.py','diarize.py') else sys.executable
            result = subprocess.run([python,str(ROOT/script),*map(str,args)],
                                    check=script != 'diarize.py', env=env, pass_fds=(worker_lock.fileno(),))
            if script == 'diarize.py' and result.returncode:
                (folder / 'voices.json').unlink(missing_ok=True)
                print('Разделение голосов не завершилось. Продолжаем расшифровку.', flush=True)
            if script=='recognize.py' and not json.loads((folder/'segments.json').read_text()):
                raise ValueError('В записи не найдено речи.')
            job['completed'].append(script)
            job_store.save(folder, job)
        montage=folder/'montage.json'
        voices=folder/'voices.json'
        stage('Готово',segments=json.loads((folder/'segments.json').read_text()),chapters=json.loads((folder/'chapters.json').read_text()),
              montage=json.loads(montage.read_text()) if montage.exists() else None,
              voices=json.loads(voices.read_text()) if voices.exists() else None,done=True)
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        stage(str(exc) if type(exc) is ValueError else 'Обработка не завершилась. Проверьте запись и повторите.',error=True)
    finally:
        if job['state'].get('done') or job['state'].get('error'):
            for artifact in folder.iterdir():
                if artifact.name not in ('job.json', '.worker.lock', '.cancel', '.process.json') and artifact.is_file(): artifact.unlink(missing_ok=True)
        worker_lock.close()
        gate.release()

def recognize_tracks(job,folder,env,worker_lock):
    """Каждую дорожку — отдельно: реплики сразу с именем участника."""
    merged,voices=[],[]
    for i,name in enumerate(job['tracks']):
        sub=folder/f'track{i}'
        sub.mkdir(exist_ok=True)
        try:
            segment_audio(folder/f'track-{i}', sub, worker_lock, whitelist=False)
        except ValueError:
            raise ValueError(f'Не удалось прочитать дорожку «{name}».')
        python=os.environ.get('ISKRA_WHISPER_PYTHON',sys.executable)
        subprocess.run([python,str(ROOT/'recognize.py'),str(sub)],check=True,env=env,pass_fds=(worker_lock.fileno(),))
        own=json.loads((sub/'segments.json').read_text())
        for seg in own: seg['speaker']=f't{i+1}'
        merged+=own
        voices.append({'id':f't{i+1}','name':name,'seconds':round(sum(s['end']-s['start'] for s in own),1)})
    merged.sort(key=lambda s:s['start'])
    if not merged: raise ValueError('В дорожках не найдено речи.')
    (folder/'segments.json').write_text(json.dumps(merged,ensure_ascii=False))
    (folder/'voices.json').write_text(json.dumps({'segments':[s['speaker'] for s in merged],'voices':voices},ensure_ascii=False))

@app.post('/voices')
def remember():
    """Запомнить голоса, которым дали имя: в следующих уроках узнаются сами."""
    token=device()
    items=(request.get_json(silent=True) or {}).get('voices') or []
    path=voice_memory(token)
    memory=json.loads(path.read_text()) if path.exists() else []
    for item in items:
        label=str(item.get('label','')).strip()[:60]
        emb=item.get('embedding')
        if not label or not isinstance(emb,str) or len(emb)>16384: continue
        memory=[m for m in memory if m['label']!=label]
        memory.append({'label':label,'role':'teacher' if item.get('role')=='teacher' else 'student','embedding':emb})
    path.write_text(json.dumps(memory[-200:]))
    path.chmod(0o600)
    return jsonify(count=len(memory))

@app.delete('/voices')
def forget():
    """Забыть все запомненные голоса этого профиля."""
    voice_memory(device()).unlink(missing_ok=True)
    return '',204

@app.post('/jobs')
def start():
    token=device()
    mode = request.form.get('mode', 'text')
    region = request.form.get('titleRegion', 'top-left')
    if mode not in ('text', 'slides') or region_box(region) is None:
        return jsonify(error='Неизвестный режим или область заголовка.'), 400
    # Приём больше не отказывает «занят»: задание всегда встаёт в очередь.
    folder=None
    try:
        size=request.content_length or 0
        if size and shutil.disk_usage(JOBS).free < 2*size+128*1024**2:
            return jsonify(error='Недостаточно свободного места на Mac для этой записи.'),413
        file=request.files.get('video')
        link=request.form.get('link','').strip()
        # Дорожки участников (Zoom «записывать звук каждого отдельно»): по
        # файлу на человека — голоса известны точно, без угадывания.
        tracks=[t for t in request.files.getlist('tracks') if t and t.filename]
        if bool(file)==bool(link):abort(400)
        jid=uuid.uuid4().hex
        folder=JOBS/jid
        folder.mkdir(mode=0o700)
        if file:file.save(folder/'input')
        names=[]
        for i,t in enumerate(tracks):
            t.save(folder/f'track-{i}')
            names.append(Path(t.filename).stem[:60] or f'Участник {i+1}')
        # Словарь предмета от страницы: подсказка распознаванию и известные ошибки.
        terms=request.form.get('terms','')
        if terms and len(terms)<200_000:
            try:
                data=json.loads(terms)
                (folder/'terms.json').write_text(json.dumps({'prompt':[str(t)[:80] for t in data.get('prompt',[])][:120],
                    'replace':[[str(h)[:80],str(w)[:80]] for h,w in data.get('replace',[]) if isinstance(h,str) and isinstance(w,str)][:400]},ensure_ascii=False))
            except (ValueError, TypeError, AttributeError): pass
        # Быстрое распознавание из UI: движок задаётся на задание и перекрывает env.
        engine=request.form.get('engine','')
        engine=engine if engine in ('whisper','gigaam','auto') else ''
        # Название урока и курса от страницы — подпись задания в виджете очереди
        # (виден в любом браузере этого профиля, не только в том, что ставил).
        lesson_title=str(request.form.get('lessonTitle',''))[:200]
        course_title=str(request.form.get('courseTitle',''))[:200]
        job={'id':jid,'owner':token,'mode':mode,'titleRegion':region,'link':link,'tracks':names,'completed':[], 'state':{'stage':'В очереди','queuedAt':time.time()},'training':request.form.get('training')=='1','engine':engine,'lessonTitle':lesson_title,'courseTitle':course_title}
        job_store.save(folder, job)
        jobs[jid]=job
        enqueue(jid)
        return jsonify(id=jid),202
    except Exception:
        if folder:shutil.rmtree(folder, ignore_errors=True)
        raise

@app.delete('/jobs/<jid>')
def cancel_job(jid):
    token = device()
    with job_mutex:
        job = jobs.get(jid)
        if not job or job['owner'] != token: abort(404)
        if job['state'].get('cancelled'): return jsonify(job['state'])
        if job['state'].get('done') or job['state'].get('error'):
            return jsonify(error='Обработка уже завершена.'), 409
        # The marker survives a service restart and is separate from the worker's
        # atomic checkpoint. Only the supervisor declares terminal cancellation.
        (JOBS / jid / '.cancel').touch(mode=0o600)
        # Ещё не запущено (ждёт в очереди) — отменяем сразу, снимая из очереди:
        # супервизора, который объявил бы отмену, здесь нет.
        with queue_cv:
            if jid in pending:
                pending.remove(jid)
                job['state'] = {'stage': 'Расшифровка отменена', 'cancelled': True}
                job_store.save(JOBS / jid, job)
                return jsonify(job['state']), 202
        job['state'] = {**job['state'], 'stage': 'Останавливаем обработку', 'cancelling': True, 'done': False}
        return jsonify(job['state']), 202

@app.get('/jobs/<jid>')
def progress(jid):
    token=device()
    job=jobs.get(jid)
    if not job or job['owner']!=token:abort(404)
    state=job['state'].copy()
    state['canCancel']=True
    with queue_cv:
        if jid in pending:
            state['queued']=True
            state['position']=pending.index(jid)+1
            state['queueAhead']=sum(1 for q in pending[:pending.index(jid)] if jobs.get(q,{}).get('owner')==token)
        elif jid in running:
            state['running']=True
    if state.get('stageStartedAt'):
        state['elapsedSeconds']=max(0, time.time()-state['stageStartedAt'])
    if state['stage']=='Скачиваем видео':
        folder=(JOBS/jid)
        try:
            current,total=downloaded(folder)
            if total:state['progress']={'step':state['stage'],'current':current,'total':total,'unit':'bytes'}
            else:state['bytes']=current
        except (FileNotFoundError, ValueError):pass
    else:
        try:
            detail=json.loads(((JOBS/jid)/'progress.json').read_text())
            if detail['step']==state['stage']:
                state['progress']=detail
                state['progressAgeSeconds']=max(0,time.time()-detail.get('updatedAt', time.time()))
        except (FileNotFoundError, ValueError):pass
    return jsonify(state)

def _queue_brief(jid, job):
    """Краткий статус задания для виджета очереди в нав-баре."""
    state=job['state']
    item={'id':jid,'mode':job.get('mode','text'),'stage':state.get('stage','')}
    if job.get('lessonTitle'): item['lessonTitle']=job['lessonTitle']
    if job.get('courseTitle'): item['courseTitle']=job['courseTitle']
    for flag in ('done','error','cancelled','cancelling'):
        if state.get(flag): item[flag]=True
    try:
        detail=json.loads((JOBS/jid/'progress.json').read_text())
        if detail.get('step')==state.get('stage') and detail.get('total'):
            item['progress']={'current':detail.get('current',0),'total':detail['total'],
                              'unit':detail.get('unit','')}
    except (FileNotFoundError, ValueError):pass
    return item

@app.get('/queue')
def queue_status():
    """Сводка очереди для виджета: что идёт и что ждёт — только задания этого
    компьютера (owner-токен). Общий счётчик + позиции."""
    token=device()
    with queue_cv:
        run_ids=[j for j in running if jobs.get(j,{}).get('owner')==token]
        pend=[(pos,j) for pos,j in enumerate(pending,1) if jobs.get(j,{}).get('owner')==token]
    running_out=[_queue_brief(j, jobs[j]) for j in run_ids if j in jobs]
    queued_out=[{**_queue_brief(j, jobs[j]),'position':pos} for pos,j in pend if j in jobs]
    return jsonify(running=running_out, queued=queued_out,
                   counts={'running':len(running_out),'queued':len(queued_out)},
                   maxParallel=QUEUE_CONFIG.max_parallel)

@app.post('/training')
def training():
    """Учитель исправил реплику — отрывок звука с правильным текстом в материал для дообучения."""
    token=device()
    body=request.get_json(silent=True) or {}
    jid=str(body.get('job',''))
    job=jobs.get(jid)
    if not job or job['owner']!=token: abort(404)
    audio=training_audio(jid)
    if not audio.exists(): return jsonify(saved=0)
    subject=''.join(c for c in str(body.get('subject',''))[:40] if c.isalnum() or c in '-_') or 'other'
    clips=TRAINING/'clips'/subject
    clips.mkdir(mode=0o700, parents=True, exist_ok=True)
    saved=0
    with open(TRAINING/'manifest.jsonl','a') as manifest:
        for item in (body.get('items') or [])[:50]:
            try: start=max(0.0,float(item['start'])-0.2); end=float(item['end'])+0.2
            except (KeyError, TypeError, ValueError): continue
            text=str(item.get('text','')).strip()[:1000]
            if not text or not 0<end-start<=30: continue
            clip=clips/f'{jid}-{int(start*1000)}.wav'
            if subprocess.run([FFMPEG,'-nostdin','-v','error','-y','-ss',f'{start:.3f}','-to',f'{end:.3f}','-i',str(audio),'-ac','1','-ar','16000',str(clip)],capture_output=True).returncode: continue
            # Одна строка — один отрывок: звук, правильный текст и как было распознано.
            manifest.write(json.dumps({'audio':str(clip.relative_to(TRAINING)),'text':text,'before':str(item.get('before',''))[:1000],
                                       'subject':subject,'job':jid,'start':round(start,3),'end':round(end,3),'at':int(time.time())},ensure_ascii=False)+'\n')
            saved+=1
    return jsonify(saved=saved)

def prune_training():
    """Звук записей, из которых так ничего и не вырезали, — не дольше TRAINING_DAYS дней."""
    folder=TRAINING/'audio'
    if not folder.exists(): return
    edge=time.time()-TRAINING_DAYS*86400
    for f in folder.glob('*.ogg'):
        if f.stat().st_mtime<edge: f.unlink(missing_ok=True)

def resume_jobs():
    # После перезапуска незавершённые задания снова встают в очередь; запускать
    # их параллельно или нет — решит диспетчер по ёмкости машины.
    for job in list(jobs.values()):
        if job['state'].get('done') or job['state'].get('error') or job['state'].get('cancelled'): continue
        enqueue(job['id'])

def idle_shutdown():
    """Stop the on-demand LaunchAgent after 30 idle minutes and no active job."""
    while True:
        time.sleep(30)
        with queue_cv:
            busy = bool(running) or bool(pending)
        if not busy and not updating.is_set() and time.monotonic()-last_activity>=IDLE_STOP_SECONDS:
            os.kill(os.getpid(),signal.SIGTERM)
            return

if __name__=='__main__':
    os.umask(0o077)
    module_lock = open(HOME / '.module.lock', 'a')
    try: fcntl.flock(module_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print('Модуль Искры уже работает. Вернитесь в браузер.', flush=True)
        sys.exit(0)
    prune_training()
    resume_jobs()
    threading.Thread(target=dispatcher, daemon=True).start()
    threading.Thread(target=idle_shutdown, daemon=True).start()
    if os.environ.get('ISKRA_PACKAGED_MODULE') == '1':
        threading.Thread(target=prepare_voice_models, daemon=True).start()
    app.run(host='127.0.0.1',port=18764,threaded=True)
