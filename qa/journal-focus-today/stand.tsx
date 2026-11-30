import React, {useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {usePointerFocus} from '../../src/lib/usePointerFocus'
import '../../src/components/teacher/journalStand/journalStand.css'
import '../../src/components/teacher/journalStand/homeworkHub.css'
const style=document.createElement('style');style.textContent=`:root{--color-bg: #fafafa;--color-bg-card:#fff;--color-bg-2:#f4f4f4;--color-bg-3:#eaeaea;--color-text:#202020;--color-text-2:#777;--color-accent:#9275df} [data-theme=dark]{--color-bg:#111;--color-bg-card:#171717;--color-bg-2:#202020;--color-bg-3:#292929;--color-text:#eee;--color-text-2:#aaa} body{background:var(--color-bg);color:var(--color-text);font:16px system-ui} *:focus-visible{outline:2px solid currentColor;outline-offset:-2px} button{color:inherit;background:var(--color-bg-card);padding:12px} section{padding:24px} .jh-header-link{font:inherit} `;document.head.append(style)
function Stand(){const host=useRef<HTMLElement>(null);usePointerFocus(host);return <><button id="outside">Вне таблицы</button><section ref={host} className="js-matrix"><button className="js-col-title jh-header-link">Практика · Разбор ошибок · Корейский</button><button className="js-cell">Проверить</button></section></>}
const root=createRoot(document.getElementById('root')!);root.render(<Stand/>);Object.assign(window,{unmountFixture:()=>root.unmount()})
