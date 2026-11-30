import './taskControls.css'
import OpticalText from './OpticalText'

import { Suspense, lazy, useState } from 'react'
import { CheckboxMark } from './Checkbox'

import { ArrowUp, ArrowDown } from './icons/appIcons'
import { type TestTask } from '../data/mockData'
import { normalizeTaskType } from '../data/taskTypeVisuals'
import { charUnits, crosswordClues, gapChoiceRows, sentenceTokens, sortRows, tfRows, type TaskAnswer } from '../data/taskTypes'
import WordBankSolver from './WordBankSolver'
import CharTilesSolver from './CharTilesSolver'
import BlockOrderSolver from './BlockOrderSolver'
import JamoTypeSolver from './JamoTypeSolver'
import WordDropSolver from './WordDropSolver'
import TrueFalseSolver from './TrueFalseSolver'
import ScreenHotspotSolver from './ScreenHotspotSolver'
import { hotspotGradable } from '../lib/screenHotspot'
import { trainerGradable } from '../lib/excelLab/spec'
const ExcelTrainer = lazy(() => import('./excelLab/ExcelTrainer'))
import DropdownGapSolver from './DropdownGapSolver'
import ColumnSortSolver from './ColumnSortSolver'
import EmbedTask from './EmbedTask'
import CrosswordSolver from './CrosswordSolver'
import DialogGapSolver from './DialogGapSolver'
import { keysOf } from '../data/hangul'
import ChamoTrace from './ChamoTrace'
import SyllableBuilder from './SyllableBuilder'
import MatchingSolver, { matchingFromMap, matchingToMap } from './MatchingSolver'
import AudioPlayer from './AudioPlayer'
import TaskVideo from './TaskVideo'

import { useIsDesktop } from '../lib/useIsDesktop'

import QuestionTable from './QuestionTable'
import GrowTextarea, { growMinHeight } from './GrowTextarea'
import CellsInput from './CellsInput'
import ScriptKeyboard, { needsScriptKeyboard, scriptKeyboardCovers } from './ScriptKeyboard'
import { useT } from '../lib/i18n'
import { bindShortWords, proseWrap } from '../lib/typography'
import { DEFAULT_IMAGE_SIZE } from '../data/taskTypes'

const VoiceAnswer = lazy(() => import('./HomeworkFlow').then(module => ({ default: module.VoiceAnswer })))
const DrillSolver = lazy(() => import('./HomeworkFlow').then(module => ({ default: module.DrillSolver })))
import TestlyTask from './TestlyTask'

/** Shared answer controls. The hosting flow owns saving and grading. */
export default function TaskAnswerControl({ task, value, onChange: updateAnswer, disabled = false }: {
 task: TestTask; value: TaskAnswer | undefined; onChange: (value: TaskAnswer) => void; disabled?: boolean
}) {
 const onChange = (next: TaskAnswer) => { if (!disabled) updateAnswer(next) }
 const t = useT()
 const tp = taskType(task)
 const isDesktop = useIsDesktop()
 const seqItems = task.sequenceItems ?? []
 const seqOrder = (value as number[] | undefined) ?? seqItems.map((_, index) => index)
 const [revealed, setRevealed] = useState<Record<string, true>>({})
 function toggleMulti(index: number) { const previous = (value as number[] | undefined) ?? []; onChange(previous.includes(index) ? previous.filter(x => x !== index) : [...previous, index]) }
 function setCell(key: string, v: string) { onChange({ ...(value as Record<string, string> | undefined), [key]: v }) }
 function moveSeq(pos: number, dir: -1 | 1) { const next=[...seqOrder]; const to=pos+dir; if(to<0||to>=next.length)return; [next[pos],next[to]]=[next[to],next[pos]];onChange(next) }
 return <Suspense fallback={<p>{t('Загрузка')}</p>}><fieldset className="task-answer-control" disabled={disabled} style={{border:0,padding:0,margin:0,minWidth:0,fontSize:'inherit'}}>
                {tp === 'fill' && task.answerSkeleton && <p style={{fontSize:20,letterSpacing:2}}>{task.answerSkeleton}</p>}
                {task.passage && <div style={{whiteSpace:'pre-wrap',marginBottom:16,overflowWrap:'anywhere'}}>{task.passageTitle && <strong>{task.passageTitle}<br/></strong>}{task.passage}</div>}
                {task.table && tp !== 'tableFill' && <QuestionTable table={task.table} mobile={!isDesktop} />}
                {/* Картинка условия. В тесте она рисуется по тем же правилам,
                    что и в домашке: без неё задание «что изображено» решить
                    нельзя, а тест собирается из тех же заданий. */}
                {task.image && (
                  <img
                    src={task.image}
                    alt=""
                    style={{
                      display: 'block', marginLeft: 0, marginBottom: 12, borderRadius: 12,
                      width: `${task.imageSize ?? DEFAULT_IMAGE_SIZE}%`, maxWidth: '100%',
                      border: '1px solid var(--color-border)', background: '#fff',
                    }}
                  />
                )}

                {/* single — radio */}
                {tp === 'single' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingLeft: 0 }}>
                    {(task.choices ?? []).map((ch, ci) => {
                      const selected = value === ci
                      return (
                        <button data-hover="layer" key={ci} onClick={() => onChange(ci)} style={{
                          display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left',
                          padding: '12px 14px', borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit',
                          border: selected ? '1.5px solid var(--color-accent)' : '1.5px solid var(--color-border-soft)',
                          background: selected ? 'var(--color-purple-soft)' : 'var(--color-bg-2)',
                          fontSize: 14, color: 'var(--color-text)', fontWeight: selected ? 600 : 400,
                        }}>
                          <div style={{ width: 18, height: 18, borderRadius: '50%', flexShrink: 0, border: selected ? '5px solid var(--color-accent)' : '2px solid var(--color-border-medium)', transition: 'background-color, color, border-color, box-shadow, opacity, transform 0.15s' }} />
                          <span style={proseWrap}>{bindShortWords(ch)}</span>
                        </button>
                      )
                    })}
                  </div>
                )}

                {/* multi — checkboxes */}
                {tp === 'multi' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingLeft: 0 }}>
                    {(task.choices ?? []).map((ch, ci) => {
                      const selected = ((value as number[] | undefined) ?? []).includes(ci)
                      return (
                        <button data-hover="layer" key={ci} onClick={() => toggleMulti(ci)} style={{
                          display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left',
                          padding: '12px 14px', borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit',
                          border: selected ? '1.5px solid var(--color-accent)' : '1.5px solid var(--color-border-soft)',
                          background: selected ? 'var(--color-purple-soft)' : 'var(--color-bg-2)',
                          fontSize: 14, color: 'var(--color-text)', fontWeight: selected ? 600 : 400,
                        }}>
                          <CheckboxMark checked={selected} />
                          <span style={proseWrap}>{bindShortWords(ch)}</span>
                        </button>
                      )
                    })}
                  </div>
                )}

                {/* Число — одно поле с родным нампадом (inputMode) и единицей
                    суффиксом; сверка по значению с допуском идёт через gradeTask().
                    Шрифт ≥16px — иначе iOS зумит при фокусе (no-jank-screen). */}
                {tp === 'numeric' && (
                  <div style={{ paddingLeft: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      value={(value as string) ?? ''}
                      onChange={e => onChange(e.target.value)}
                      inputMode={task.numpad === false ? undefined : ((task.decimal ?? true) ? 'decimal' : 'numeric')}
                      placeholder={t('Число…')}
                      aria-label={t('Твой ответ — число')}
                      style={{ flex: '0 1 220px', minWidth: 0, boxSizing: 'border-box', padding: '12px 14px', borderRadius: 12, border: '1.5px solid var(--color-border-soft)', background: 'var(--color-bg-input)', fontSize: 17, fontWeight: 600, color: 'var(--color-text)', outline: 'none', fontFamily: 'inherit' }}
                    />
                    {!!task.unit && <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-text-3)', flexShrink: 0 }}>{task.unit}</span>}
                  </div>
                )}

                {/* fill / extended — растущее поле ответа (разница только в
                    подсказке: короткий ответ или развёрнутый).
                    Сюда же падает недозаполненная письменность (тип выбран, а
                    буква или слог не указаны): без этого запаса такое задание
                    осталось бы вовсе без поля ответа — решить его нельзя. */}
                {/* Клетки бланка ЕГЭ: ответ fill по клеткам, цифры по порядку. */}
                {tp === 'fill' && !!task.cells && (
                  <div style={{ paddingLeft: 0 }}>
                    <CellsInput
                      value={(value as string) ?? ''}
                      count={task.cells}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {((tp === 'fill' && !task.cells) || tp === 'extended'
                  || (tp === 'trace' && !task.chamo)
                  || (tp === 'buildSyllable' && !task.syllable)
                  || ((tp === 'unscramble' || tp === 'charBank') && charUnits(task.answer ?? '').length < 2)
                  || (tp === 'blockOrder' && seqItems.length === 0)
                  || (tp === 'jamoType' && charUnits(task.answer ?? '').flatMap(keysOf).length < 2)
                  || (tp === 'dialogGap' && (!task.answer?.trim() || (task.dialog?.length ?? 0) < 2))
                  || (tp === 'wordDrop' && !(task.gaps ?? []).some(g => !!g.answer?.trim()))
                  || (tp === 'crossword' && crosswordClues(task).length < 2)
                  || (tp === 'trueFalse' && tfRows(task).length === 0)
                  || (tp === 'dropdownGap' && gapChoiceRows(task).length === 0)
                  || (tp === 'columnSort' && sortRows(task).length === 0)
                  || (tp === 'screenHotspot' && !task.publicView && !hotspotGradable(task.hotspot))
                  || (tp === 'excelTrainer' && !task.publicView && !trainerGradable(task.trainer))) && (
                  <div style={{ paddingLeft: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <GrowTextarea
                      value={(value as string) ?? ''}
                      onChange={v => onChange(v)}
                      placeholder={tp === 'fill' ? t('Твой ответ…') : t('Развёрнутый ответ…')}
                      minHeight={TEST_ANSWER_MIN_H}
                      inputMode={scriptKeyboardCovers(task.answer) ? 'none' : undefined}
                      style={{ width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 12, border: '1.5px solid var(--color-border-soft)', background: 'var(--color-bg-input)', fontSize: 14, color: 'var(--color-text)', outline: 'none', fontFamily: 'inherit' }}
                    />
                    {/* Ответ письмом, которого нет на клавиатуре ученика (ScriptKeyboard). */}
                    {needsScriptKeyboard(task.answer) && (
                      <ScriptKeyboard
                        answer={task.answer}
                        value={value as string | undefined}
                        onChange={v => onChange(v)}
                      />
                    )}
                  </div>
                )}

                {/* matching — соединить пары: правые части перемешаны в банке.
                    Ответ пишется картой left→right — ровно её ждёт gradeTask(). */}
                {tp === 'matching' && (task.pairs?.length ?? 0) >= 2 && (
                  <div style={{ paddingLeft: 0 }}>
                    <MatchingSolver
                      pairs={task.pairs!}
                      value={matchingFromMap(task.pairs!, value)}
                      onChange={next => onChange(matchingToMap(task.pairs!, next))}
                    />
                  </div>
                )}

                {/* sequence — reorderable list */}
                {tp === 'sequence' && seqItems.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingLeft: 0 }}>
                    {seqOrder.map((itemIdx, pos) => (
                      <div key={itemIdx} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ width: 22, height: 22, borderRadius: 7, background: 'var(--color-yellow-soft)', color: 'var(--color-yellow-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, flexShrink: 0 }}>{pos + 1}</span>
                        <div style={{ flex: 1, padding: '10px 12px', borderRadius: 10, background: 'var(--color-bg-2)', border: '1px solid var(--color-border-soft)', fontSize: 14, color: 'var(--color-text)' }}>
                          {seqItems[itemIdx]}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <button data-hover="layer" aria-label={t('Переместить выше') + ' ' + (pos + 1)} onClick={() => moveSeq(pos, -1)} disabled={pos === 0}
                            style={{ width: 24, height: 22, borderRadius: 6, border: 'none', background: 'var(--color-bg-3)', cursor: pos === 0 ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: pos === 0 ? 0.4 : 1 }}>
                            <ArrowUp size={12} style={{ color: 'var(--color-text-3)' }} />
                          </button>
                          <button data-hover="layer" aria-label={t('Переместить ниже') + ' ' + (pos + 1)} onClick={() => moveSeq(pos, 1)} disabled={pos === seqOrder.length - 1}
                            style={{ width: 24, height: 22, borderRadius: 6, border: 'none', background: 'var(--color-bg-3)', cursor: pos === seqOrder.length - 1 ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: pos === seqOrder.length - 1 ? 0.4 : 1 }}>
                            <ArrowDown size={12} style={{ color: 'var(--color-text-3)' }} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* blockOrder — собрать последовательность тапами из банка блоков */}
                {tp === 'blockOrder' && seqItems.length > 0 && (
                  <div style={{ paddingLeft: 0 }}>
                    <BlockOrderSolver
                      items={seqItems}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {/* unscramble / charBank — сборка слова тапами по плиткам-слогам */}
                {(tp === 'unscramble' || tp === 'charBank') && charUnits(task.answer ?? '').length >= 2 && (
                  <div style={{ paddingLeft: 0 }}>
                    <CharTilesSolver
                      mode={tp === 'unscramble' ? 'unscramble' : 'bank'}
                      answer={task.answer!}
                      distractors={task.distractors}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {/* jamoType — экранная клавиатура: слоги складываются из нажатий */}
                {tp === 'jamoType' && charUnits(task.answer ?? '').flatMap(keysOf).length >= 2 && (
                  <div style={{ paddingLeft: 0 }}>
                    <JamoTypeSolver
                      answer={task.answer!}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {/* dialogGap — озвученный диалог с пропуском */}
                {tp === 'dialogGap' && (task.dialog?.length ?? 0) >= 2 && !!task.answer?.trim() && (
                  <div style={{ paddingLeft: 0 }}>
                    <DialogGapSolver
                      dialog={task.dialog!}
                      answer={task.answer!}
                      distractors={task.distractors}
                      lang={task.lang}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {/* wordDrop — пропуски в пачке строк по общему банку слов */}
                {tp === 'wordDrop' && (task.gaps ?? []).some(g => !!g.answer?.trim()) && (
                  <div style={{ paddingLeft: 0 }}>
                    <WordDropSolver
                      rows={(task.gaps ?? []).filter(g => !!g.answer?.trim())}
                      distractors={task.distractors}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {/* trueFalse — утверждения к тексту: верно / неверно / не указано */}
                {tp === 'trueFalse' && tfRows(task).length > 0 && (
                  <div style={{ paddingLeft: 0 }}>
                    <TrueFalseSolver
                      rows={tfRows(task)}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {/* dropdownGap — форма выбирается прямо в строке */}
                {tp === 'dropdownGap' && gapChoiceRows(task).length > 0 && (
                  <div style={{ paddingLeft: 0 }}>
                    <DropdownGapSolver
                      text={task.gapText ?? ''}
                      gaps={gapChoiceRows(task)}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {/* screenHotspot — нажать туда, куда нажали бы в программе */}
                {tp === 'screenHotspot' && (task.publicView || hotspotGradable(task.hotspot)) && task.hotspot && (
                  <div style={{ paddingLeft: 0 }}>
                    <ScreenHotspotSolver
                      spec={task.hotspot}
                      blind={task.publicView}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {/* excelTrainer — таблица пересчитывается, «исправь формулу» */}
                {tp === 'excelTrainer' && (task.publicView || trainerGradable(task.trainer)) && task.trainer && (
                  <div style={{ paddingLeft: 0 }}>
                    <Suspense fallback={null}>
                      <ExcelTrainer
                        spec={task.trainer}
                        value={(value as string) ?? undefined}
                        onChange={v => onChange(v)}
                      />
                    </Suspense>
                  </div>
                )}

                {/* columnSort — разложить предметы по именованным корзинам */}
                {tp === 'columnSort' && sortRows(task).length > 0
                  && (task.columns ?? []).filter(c => c.trim()).length >= 2 && (
                  <div style={{ paddingLeft: 0 }}>
                    <ColumnSortSolver
                      columns={(task.columns ?? []).filter(c => c.trim())}
                      items={sortRows(task)}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {/* embed — чужое упражнение; засчитывается прохождение */}
                {tp === 'embed' && !!task.embedUrl?.trim() && (
                  <div style={{ paddingLeft: 0 }}>
                    <EmbedTask
                      url={task.embedUrl}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {/* crossword — вспомнить слово по значению */}
                {tp === 'crossword' && crosswordClues(task).length >= 2 && (
                  <div style={{ paddingLeft: 0 }}>
                    <CrosswordSolver
                      clues={crosswordClues(task)}
                      layout={task.publicCrossword}
                      symbols={task.publicSymbols}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {/* tableFill — cells with blanks */}
                {tp === 'tableFill' && task.table && (
                  <div style={{ paddingLeft: 0 }}>
                    {/* Unified table renderer — tests keep their per-cell answer
                        map and treat both empty and blank cells as fill-in. */}
                    <QuestionTable
                      table={task.table}
                      mobile={!isDesktop}
                      interactive
                      blankAsInput
                      cellValue={key => (value as Record<string, string> | undefined)?.[key] ?? ''}
                      onCellChange={(key, v) => setCell(key, v)}
                    />
                  </div>
                )}

                {/* whiteboard — textarea fallback */}
                {tp === 'whiteboard' && (
                  <div style={{ paddingLeft: 0 }}>
                    <GrowTextarea
                      value={(value as string) ?? ''}
                      onChange={v => onChange(v)}
                      placeholder={t('Опиши решение (рисунок на доске приложишь учителю)…')}
                      minHeight={TEST_ANSWER_MIN_H}
                      style={{ width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 12, border: '1.5px solid var(--color-border-soft)', background: 'var(--color-bg-input)', fontSize: 14, color: 'var(--color-text)', outline: 'none', fontFamily: 'inherit' }}
                    />
                  </div>
                )}

                {/* wordBank / listenBank — arrange word tiles (auto-graded via gradeTask) */}
                {(tp === 'wordBank' || tp === 'listenBank') && (
                  <div style={{ paddingLeft: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {tp === 'listenBank' && (
                      <AudioPlayer audioUrl={task.audioUrl} ttsText={task.ttsText} ttsVoice={task.ttsVoice} allowSlow={task.allowSlow} lang={task.lang} />
                    )}
                    <WordBankSolver
                      tokens={sentenceTokens(task.sentence ?? '')}
                      distractors={task.distractors ?? []}
                      value={(value as string[] | undefined) ?? []}
                      onChange={words => onChange(words)}
                    />
                  </div>
                )}

                {/* listenType — audio dictation: hear → type (auto-graded) */}
                {tp === 'listenType' && (
                  <div style={{ paddingLeft: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <AudioPlayer audioUrl={task.audioUrl} ttsText={task.ttsText} ttsVoice={task.ttsVoice} allowSlow={task.allowSlow} lang={task.lang} />
                    <GrowTextarea
                      value={(value as string) ?? ''}
                      onChange={v => onChange(v)}
                      placeholder={t('Напечатай, что услышал…')}
                      minHeight={TEST_ANSWER_MIN_H}
                      inputMode={scriptKeyboardCovers(task.answer) ? 'none' : undefined}
                      style={{ width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 12, border: '1.5px solid var(--color-border-soft)', background: 'var(--color-bg-input)', fontSize: 14, color: 'var(--color-text)', outline: 'none', fontFamily: 'inherit' }}
                    />
                    {needsScriptKeyboard(task.answer) && (
                      <ScriptKeyboard
                        answer={task.answer}
                        value={value as string | undefined}
                        onChange={v => onChange(v)}
                      />
                    )}
                  </div>
                )}

                {/* minimalPair — audio + pick which of two look-alikes was heard (auto-graded) */}
                {tp === 'minimalPair' && (
                  <div style={{ paddingLeft: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <AudioPlayer audioUrl={task.audioUrl} ttsText={task.ttsText} ttsVoice={task.ttsVoice} allowSlow={task.allowSlow} lang={task.lang} />
                    <div style={{ display: 'flex', gap: 10 }}>
                      {(['A', 'B'] as const).map(side => {
                        const label = side === 'A' ? task.pairA : task.pairB
                        const selected = value === side
                        return (
                          <button data-hover="layer" key={side} onClick={() => onChange(side)} style={{
                            flex: 1, padding: '14px 16px', borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit',
                            fontSize: 15, fontWeight: 700, textAlign: 'center',
                            border: selected ? '1.5px solid var(--color-accent)' : '1.5px solid var(--color-border-soft)',
                            background: selected ? 'var(--color-purple-soft)' : 'var(--color-bg-2)',
                            color: selected ? 'var(--color-accent)' : 'var(--color-text)',
                          }}>
                            <OpticalText as="iskra-button-label">{label || side}</OpticalText>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* trace — обводка буквы по чертам. Ответ один: 'done', когда
                    пройдены все черты; сверять тут нечего, см. taskTypes.ts. */}
                {tp === 'trace' && task.chamo && (
                  <div style={{ paddingLeft: 0 }}>
                    <ChamoTrace
                      chamo={task.chamo}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {/* videoWatch — ролик прямо в тесте. Ответ набирает плеер:
                    засчитанный просмотр и есть выполненное задание. */}
                {tp === 'videoWatch' && task.videoUrl && (
                  <div style={{ paddingLeft: 0 }}>
                    <TaskVideo
                      url={task.videoUrl}
                      title={task.question?.trim() || task.label || t('Видео')}
                      credit={task.videoCredit}
                      startSeconds={task.videoStart}
                      watchSeconds={task.videoWatchSeconds}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}

                {/* buildSyllable — слог собирают из букв; ответ пишется списком
                    букв через запятую, ровно его ждёт gradeTask(). */}
                {tp === 'buildSyllable' && task.syllable && (
                  <div style={{ paddingLeft: 0 }}>
                    <SyllableBuilder
                      syllable={task.syllable}
                      value={(value as string) ?? undefined}
                      onChange={v => onChange(v)}
                    />
                  </div>
                )}
 {tp === 'speaking' && <VoiceAnswer value={value as string | undefined} maxSeconds={task.responseSeconds ?? 90} disabled={disabled} onChange={onChange} target={task.targetText} lang={task.lang} />}
 {(tp === 'imageDescribe' || tp === 'imageCompare') && <>
 <div style={{display:'flex',flexWrap:'wrap',gap:12}}>{(task.images ?? []).map((src,index)=><img key={index} src={src} alt={t('Изображение')+' '+(index+1)} style={{maxWidth:'100%',maxHeight:300,objectFit:'contain',borderRadius:16}}/>)}</div>
 {task.responseMode === 'speak' ? <VoiceAnswer value={value as string | undefined} maxSeconds={task.responseSeconds ?? 90} disabled={disabled} onChange={onChange} /> : <GrowTextarea value={(value as string) ?? ''} onChange={onChange} minHeight={TEST_ANSWER_MIN_H} placeholder={t('Опиши, что видишь…')} style={{width:'100%',fontSize:16,background:'var(--color-bg-input)',color:'var(--color-text)',border:'1px solid var(--color-border)',borderRadius:16,padding:14}}/>}</>}
 {tp === 'pattern' && <DrillSolver pattern={task.pattern} gloss={task.patternGloss} items={(task.patternItems ?? []).filter(item => !!item.answer?.trim())} value={value as string | undefined} disabled={disabled} showVerdict={false} revealed={revealed} accent="var(--color-accent)" soft="var(--color-purple-soft)" onChange={onChange} onReveal={index=>{if(task.publicView)return;setRevealed(previous=>({...previous,[String(index)]:true}))}}/>}
 {tp === 'flashcard' && <><div style={{fontSize:22,marginBottom:12}}>{task.front}</div><GrowTextarea value={(value as string) ?? ''} onChange={onChange} minHeight={TEST_ANSWER_MIN_H} placeholder={t('Впиши перевод…')} style={{width:'100%',fontSize:16,padding:14,borderRadius:16,background:'var(--color-bg-input)',color:'var(--color-text)',border:'1px solid var(--color-border)'}}/></>}
 {tp === 'testly' && <TestlyTask test={task.testly} value={value as string | undefined} disabled={disabled} onChange={onChange}/>}
 </fieldset></Suspense>
}
function taskType(t: TestTask) { return normalizeTaskType(t.type) }
const TEST_ANSWER_MIN_H = growMinHeight(4, 14, 11, 1.5)
