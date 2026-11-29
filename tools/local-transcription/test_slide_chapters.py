import importlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from slide_chapters import heading, heading_candidates, pick, running_labels, scan, same, suspicious, wider_regions, single_title


class SlideChapterTests(unittest.TestCase):
    def test_noise_never_beats_or_replaces_real_heading(self):
        for noise in ['V гч ···', 'sm rч ···', 'mm o ···', 'om V', 'мт ч ···', 'mm ч ···']:
            self.assertTrue(suspicious(noise))
            # Ellipsis/mixed-script fragments must not outrank a readable heading.
            self.assertEqual(heading([{'text':noise,'height':.3,'y':0}, {'text':'ТРИПАНОСОМА','height':.1,'y':.2}]), 'ТРИПАНОСОМА')
            # A frame with only shards has no heading: better no chapter than «om V».
            self.assertEqual(heading([{'text':noise,'height':.3,'y':0}]), '')
        for short in ['pH', 'Na', 'Ёж', 'ДНК', 'РНК']:
            self.assertEqual(heading([{'text':short,'height':.1,'y':.1}]), short)

    def test_global_unique_titles_and_first_appearance(self):
        def read(t):
            return 'ТРИПАНОСОМА' if t < 6 or t >= 14 else 'ЛЯМБЛИЯ'
        result = scan(read, 20)
        self.assertEqual(result, [{'start':0,'title':'ТРИПАНОСОМА'}, {'start':6,'title':'ЛЯМБЛИЯ'}])
    def test_refines_transition_and_ignores_transient_overlay(self):
        def read(t):
            if t == 2:return 'Инструменты рисования'
            if t < 7.25:return 'Первая тема'
            return 'Вторая тема'
        result = scan(read, 16)
        self.assertEqual([c['title'] for c in result], ['Первая тема','Вторая тема'])
        self.assertLessEqual(abs(result[1]['start']-7.25),.5)
    def test_distinct_short_titles_and_numbered_subtopics(self):
        self.assertFalse(same('ДНК','РНК'))
        self.assertFalse(same('Деление клетки 1','Деление клетки 2'))
        self.assertTrue(same('ТРИПАНОСОМА','Трипаносома.'))
    def test_title_beats_body_footer_and_page_number(self):
        lines=[{'text':'БИОЛОГИЯ • ЕГЭ 16','height':.2,'y':.05},
               {'text':'1. Жгутиковое паразитическое простейшее','height':.12,'y':.5},
               {'text':'ТРИПАНОСОМА','height':.15,'y':.1},
               {'text':'16','height':.2,'y':.1}]
        self.assertEqual(heading(lines),'ТРИПАНОСОМА')
        self.assertEqual(heading([lines[0],lines[3]]),'')
    def test_slide_pipeline_does_not_run_speech_or_modify_existing_job(self):
        with tempfile.TemporaryDirectory() as root, patch.dict(os.environ,ISKRA_TRANSCRIPTION_HOME=root):
            import server
            s=importlib.reload(server)
            folder=s.JOBS/('b'*32);folder.mkdir();(folder/'input').write_bytes(b'fixture')
            job={'id':folder.name,'owner':'a'*64,'link':'','mode':'slides','titleRegion':'top-left','completed':[],'state':{'stage':'Запись принята'}}
            s.gate.acquire()
            def run(cmd,**kwargs):
                self.assertEqual(Path(cmd[1]).name,'slide_chapters.py')
                (folder/'chapters.json').write_text('[{"start":0,"title":"ТРИПАНОСОМА"}]')
                return subprocess.CompletedProcess(cmd,0)
            with patch.object(s,'ensure_models') as models,patch.object(s.subprocess,'run',side_effect=run) as worker:
                s.run_pipeline(job,folder,'')
            models.assert_not_called();self.assertEqual(worker.call_count,1)
            self.assertTrue(job['state']['done']);self.assertEqual(job['state']['mode'],'slides')
            self.assertNotIn('segments',job['state']);self.assertNotIn('montage',job['state'])
            self.assertFalse(s.gate.locked())
    def test_empty_scan_does_not_invent_chapters(self):
        self.assertEqual(scan(lambda _: '',20),[])

    # Rows measured on the real lesson «Класс Амфибии» (Vision, top-left band):
    # a green rubric pill «ЗЕМНОВОДНЫЕ» above every slide title.
    def test_larger_title_beats_rubric_pill_above_it(self):
        rows = [{'text':'ЗЕМНОВОДНЫЕ','y':.389,'height':.148}, {'text':'Ароморфозы земноводных','y':.742,'height':.205}]
        self.assertEqual(heading(rows), 'Ароморфозы земноводных')
        rows = [{'text':'ЗЕМНОВОДНЫЕ','y':.414,'height':.112}, {'text':'І Класс Земноводные','y':.722,'height':.229}]
        self.assertEqual(heading(rows), 'Класс Земноводные')

    def test_same_size_lines_prefer_the_top_one(self):
        rows = [{'text':'Подзаголовок темы','y':.6,'height':.2}, {'text':'Митохондрии','y':.1,'height':.21}]
        self.assertEqual(heading(rows), 'Митохондрии')

    def test_accent_bar_and_decoration_are_not_part_of_title(self):
        for raw, title in [('І Кожа и кожные железы','Кожа и кожные железы'),
                           ('Позвоночник и плечевой пояс +','Позвоночник и плечевой пояс'), ('II Закон Менделя','II Закон Менделя')]:
            self.assertEqual(heading([{'text':raw,'y':.1,'height':.2}]), title)

    def test_accent_bar_read_as_pipe_keeps_the_title(self):
        # Teacher's Mac, 29.11.2026: Vision read the green bar left of every
        # «Класс Амфибии» title as «|»; the edge-shard filter dropped them all
        # and the recording got one chapter.
        for raw, title in [('| Ароморфозы земноводных','Ароморфозы земноводных'), ('|Метаморфоз лягушки','Метаморфоз лягушки'),
                           ('1 Скелет лягушки','Скелет лягушки'), ('l Дыхание взрослой лягушки','Дыхание взрослой лягушки')]:
            self.assertEqual(heading([{'text':raw,'y':.2,'height':.4}]), title)
        # Real frame-edge shards stay out.
        for junk in ['| Uy KneTorue', '/Uy …', '|', '1. Парные конечности']:
            self.assertEqual(heading([{'text':junk,'y':.2,'height':.4}]), '', junk)

    def test_running_label_is_skipped_for_the_title_below(self):
        frames = [('ЗЕМНОВОДНЫЕ', t) for t in ['Скелет лягушки','Скелет лягушки','Органы чувств','Органы чувств','Метаморфоз']]
        labels = running_labels([tuple(f) for f in frames] + [('Земноводные',)])
        self.assertEqual(labels, ['ЗЕМНОВОДНЫЕ'])
        self.assertEqual(pick(('ЗЕМНОВОДНЫЕ','Скелет лягушки'), labels), 'Скелет лягушки')
        # A frame with only the label still gives it (title slide).
        self.assertEqual(pick(('Земноводные',), labels), 'Земноводные')
        # One real title on every frame of a short clip is not a running label.
        self.assertEqual(running_labels([('Митоз',)]*6), [])

    def test_single_title_retries_wider_zones(self):
        self.assertTrue(single_title({'distinctTitles':1,'readFrames':120}, 793))
        self.assertFalse(single_title({'distinctTitles':1,'readFrames':120}, 90))
        self.assertFalse(single_title({'distinctTitles':12,'readFrames':120}, 793))
        zones = wider_regions('custom:0,0.02,0.5,0.12')
        self.assertEqual(zones[-1], 'top')
        self.assertTrue(zones[0].startswith('custom:0.0000,0.0000,0.7500,0.36'))
        self.assertEqual(wider_regions('top'), [])

if __name__=='__main__':unittest.main()
