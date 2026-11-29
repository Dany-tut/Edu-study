// Original Loop geometry. No icon-library geometry is read by this renderer.
const fs=require('fs');
const P=(d,c='',fill='none',w=2.3)=>`<path d="${d}" fill="${fill}"${c?` stroke="${c}"`:''} stroke-width="${w}"/>`;
const O=d=>P(d,'#F4A55A');const S=d=>P(d,'','#ECE5FF');
const dot=(x,y,r=1.8,c='#F4A55A')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="none"/>`;
const G=(s,transform)=>`<g transform="${transform}">${s}</g>`;
const minus=P('M5 17q11-2 22-1')+O('m25 15 2 1');
const plus=P('M16 4q-2 10-1 24M4 17q12-2 24-1')+O('m25 16 3 0');
const cross=P('M7 5q9 12 19 21M26 5Q16 15 5 27')+O('m23 23 3 3');
const tick=P('m4 16 9 10Q20 17 29 5','', 'none',2.7)+O('m3 8 2 2');
const ring=S('M13 3q16-2 16 13T15 29Q1 28 3 15 4 5 13 3z')+P('M23 4Q8-2 4 10T9 27q13 7 19-6 2-4 1-7')+dot(27,6);
const square=S('m5 4 23-1-1 25-24 1z')+P('m5 4 23-1-1 25-24 1z');
const arrow=P('M3 18q12-3 25-2M20 6q4 5 9 10-4 6-10 10')+O('m3 10 3 1');
const chev=P('M10 5q7 6 13 11-7 6-14 12')+O('m12 25-3 3');
const doc=P('m7 3 14-1 7 7-1 20-22 1z')+S('m21 2 7 7h-7z')+P('m21 2 7 7h-7z');
const lines=P('m10 15 12-1M10 20l11-1M10 25l7-1');
const book=S('M5 5q6-3 11 1 5-4 12-2l-1 22q-7-2-12 2-4-3-11-2z')+P('M5 5q6-3 11 1 5-4 12-2l-1 22q-7-2-12 2-4-3-11-2zM16 6l-1 22')+O('m21 9 4-1M21 13l3-1');
const person=P('M10 4q8-2 7 5-1 7-7 5-7-2-3-8M3 29q-2-12 10-11 11 1 9 11');
const people=person+P('M23 7q7-1 5 5M26 19q6 2 4 9')+dot(27,3);
const bubble=S('M13 4q17-3 17 11 0 13-18 11l-8 4 2-8Q-3 8 13 4z')+P('M13 4q17-3 17 11 0 13-18 11l-8 4 2-8Q-3 8 13 4z');
const cal=S('m5 6 23-2 1 24-24 1z')+P('m5 6 23-2 1 24-24 1zM5 13l23-2M10 2v7M22 1v7');
const clock=ring+P('M15 8v9l7 3');
const search=S('M12 4q11-1 11 9 0 11-11 10Q2 22 3 12 4 4 12 4z')+P('M12 4q11-1 11 9 0 11-11 10Q2 22 3 12 4 4 12 4zM21 22l8 7')+O('m8 8 3-1');
const bell=S('M7 14q0-10 9-10 9 0 9 10 0 8 4 10-13 5-25 0 4-3 3-10')+P('M7 14q0-10 9-10 9 0 9 10 0 8 4 10-13 5-25 0 4-3 3-10M12 29q4 3 8-1')+O('m26 4 3-2M29 9l2-1');
const lock=S('m6 14 22-1-1 16-22 1z')+P('m6 14 22-1-1 16-22 1zM10 13V8q0-7 7-6t6 11M16 21v3')+O('m26 5 3-2');
const image=S('m4 5 25-2-1 25-25 1z')+P('m4 5 25-2-1 25-25 1zM4 24l8-9 6 5 4-5 6 7')+dot(22,10,2.3);
const folder=P('M3 10V5l9-1 4 5 14-1-2 20-25 1z')+O('m7 14 13-1');
const shield=S('M16 3 29 7q2 14-14 23Q1 22 3 8z')+P('M16 3 29 7q2 14-14 23Q1 22 3 8z');
const screen=P('m3 4 27-1-1 21-27 1zM15 25v5M8 30l16-1')+O('m6 9 4-1');
const chart=P('M4 3 3 29l27-1');
const bag=S('m6 10 22-1 2 20-26 1z')+P('m6 10 22-1 2 20-26 1zM11 12V7q0-8 9-4 3 1 2 8');
const leaf=S('M28 3q-28-1-25 19 6 16 22-3z')+P('M28 3q-28-1-25 19 6 16 22-3zM5 29 24 8M12 21l-1-8M17 15l7 1');
const flame=S('M15 2q5 7 2 12 8-4 8-8 10 15 1 22-11 7-20-1Q-2 18 10 8q-2 7 1 10 7-6 4-16z')+P('M15 2q5 7 2 12 8-4 8-8 10 15 1 22-11 7-20-1Q-2 18 10 8q-2 7 1 10 7-6 4-16z')+O('M13 26q-2-5 3-8');
const star=S('m16 2 4 9 11 1-8 8 2 11-10-6-10 5 2-11-6-7 11-1z')+P('m16 2 4 9 11 1-8 8 2 11-10-6-10 5 2-11-6-7 11-1z');
const heart=S('M16 8Q5-5 2 9q-4 9 14 21 19-14 14-24-6-10-14 2z')+P('M16 8Q5-5 2 9q-4 9 14 21 19-14 14-24-6-10-14 2z');
const pencil=P('m5 20 17-17 7 6-18 17-8 3zM19 6l7 6M5 20l6 6')+O('m3 29 8-3');
const curve=P('M6 12Q10 0 23 6t4 18q-7 9-18 1M4 4l1 10 10-2')+O('m5 24-2 1');
const A={};function put(names,s){for(const n of names.split(' '))A[n]=s}function rotate(s,a){return G(s,`rotate(${a} 16 16)`)}
put('X',cross);put('Check',tick);put('Plus',plus);put('Minus',minus);
put('ArrowRight',arrow);put('ArrowLeft',rotate(arrow,180));put('ArrowUp',rotate(arrow,-90));put('ArrowDown',rotate(arrow,90));put('ArrowUpRight',rotate(arrow,-45));
put('ChevronRight',chev);put('ChevronLeft',rotate(chev,180));put('ChevronDown',rotate(chev,90));put('ChevronUp',rotate(chev,-90));
const dbl=G(chev,'translate(-4 0) scale(.8 1)')+G(chev,'translate(8 0) scale(.8 1)');put('ChevronsRight',dbl);put('ChevronsLeft',rotate(dbl,180));put('ChevronsUpDown',P('m10 10 6-7 6 6M10 23l6 7 6-8')+O('m20 26 2-4'));
put('ArrowLeftRight ArrowRightLeft',G(arrow,'translate(0 -3) scale(1 .6)')+G(rotate(arrow,180),'translate(0 16) scale(1 .6)'));
put('ArrowUpDown',rotate(A.ArrowLeftRight,90));put('ArrowRightToLine',G(arrow,'scale(.8 1)')+P('m29 4-1 25'));put('ArrowDownToLine',rotate(A.ArrowRightToLine,90));
put('CornerDownRight',P('M5 3v15q0 3 5 3l18-1M21 12l8 8-8 8')+O('m5 3 0 4'));put('CornerUpRight',G(A.CornerDownRight,'translate(0 32) scale(1 -1)'));put('CornerUpLeft',G(A.CornerUpRight,'translate(32 0) scale(-1 1)'));
put('Undo2 RotateCcw',curve);put('RotateCw',G(curve,'translate(32 0) scale(-1 1)'));put('RefreshCw',P('M3 12Q7 0 20 4l8 7M29 3l-1 9-9-1M29 20q-5 13-18 7l-8-6M3 29l1-9 10 1')+O('m26 10 2 2'));
put('Repeat',P('m5 11 1-6 22-1M22 1l7 4-7 5M27 21l-1 6-22 1M9 31l-7-3 6-6')+O('m25 4 3 1'));
put('Shuffle',P('M3 6q12-2 15 11t12 9M23 20l7 6-8 4M3 27q7 0 9-7M19 9q2-4 11-4M23 1l7 4-5 6')+O('m26 5 4 0'));
put('Circle',ring);put('CircleDashed',P('M13 3 20 4M26 8l3 6M28 21l-4 6M17 29l-7-2M4 22l-1-7M5 8l3-3')+dot(28,5));put('Square',square);
put('CircleDot Radio',ring+dot(16,16,4,'#5C47BD'));put('CheckCircle CheckCircle2 CircleCheck',ring+G(tick,'translate(5 4) scale(.7)'));put('CheckSquare',square+G(tick,'translate(6 6) scale(.65)'));
put('CheckCheck',G(tick,'translate(-1 3) scale(.75)')+G(tick,'translate(9 -2) scale(.75)'));
put('XCircle CircleX',ring+G(cross,'translate(7 7) scale(.55)'));put('PlusCircle CirclePlus',ring+G(plus,'translate(8 8) scale(.5)'));put('CircleMinus',ring+G(minus,'translate(8 8) scale(.5)'));
put('Delete',P('m11 5 19-1-1 24-18 1L1 17z')+G(cross,'translate(13 9) scale(.4)'));
put('Menu',P('M4 7q11-2 24-1M4 16l23-1M4 25l16-1')+O('m23 6 5 0'));
put('MoreHorizontal',dot(6,17,2,'#5C47BD')+dot(16,16,2,'#5C47BD')+dot(27,15,2));put('MoreVertical',rotate(A.MoreHorizontal,90));
put('GripVertical',[7,16,25].map(y=>dot(10,y,1.5,'#5C47BD')+dot(22,y-1,1.5,y===7?'#F4A55A':'#5C47BD')).join(''));put('GripHorizontal',rotate(A.GripVertical,90));
put('Loader2',P('M27 9Q19-3 7 6T5 25q11 10 21-2')+O('m27 16 1 3'));
put('Maximize Maximize2',P('M3 12 4 4l9-1M20 3l9 1-1 8M29 21l-1 8-9 1M12 29l-9-1 1-8')+O('m4 4 4 4'));
put('Minimize',P('M3 3l9 9M12 3v9H3M29 29l-9-9M20 29v-9h9')+O('m23 23 5 5'));
put('BoxSelect',A.CircleDashed+P('m7 5 16-1 5 4-1 16-4 5-16-1-4-4 1-15z','', 'none',1.3));
put('MousePointer2 MousePointerClick',S('m5 3 21 15-11 2-6 11z')+P('m5 3 21 15-11 2-6 11zM15 20l7 9')+O('m25 5 3-3M28 11h3'));
put('ZoomIn',search+G(plus,'translate(7 6) scale(.35)'));put('ZoomOut',search+G(minus,'translate(7 6) scale(.35)'));
// Navigation, accounts and communication.
put('Home',P('M4 16 14 5q2-2 4 0l11 10M8 13l-1 15 8 1v-9q4-3 6 0v8l7-1-1-14')+O('m24 4 3-2M29 8h2'));
put('User',person+dot(27,5));put('Users UsersRound',people);put('UserCircle',ring+G(person,'translate(7 6) scale(.65)'));put('UserPlus',G(person,'translate(-1 0) scale(.8 1)')+G(plus,'translate(21 8) scale(.33)'));put('UserCheck',G(person,'translate(-1 0) scale(.8 1)')+G(tick,'translate(19 10) scale(.4)'));
put('MessageCircle MessageSquare',bubble+P('m9 12 13-1M9 17h8')+dot(28,4));put('MessageSquarePlus',bubble+G(plus,'translate(8 7) scale(.55)'));put('MessagesSquare',G(bubble,'translate(7 -1) scale(.8)')+P('M3 10Q-2 23 9 26l-3 5 12-3')+O('m3 9 1-3'));
put('MessageCircleQuestion',bubble+P('M12 11q2-5 7-1t-3 7v2')+dot(16,23,1.2));
put('Send',P('M2 14 30 2 21 30l-7-12zM14 18 30 2')+O('m6 28 4-4'));
put('Phone',P('m9 3-6 5q-2 12 17 22l9-6-7-7-5 4q-7-4-8-10l5-4z')+O('m24 4 3 3'));
put('Mail',P('m3 6 27-2-1 24-26 1zM3 8l13 12L29 6')+O('m24 10 4-3'));
put('Search',search);put('Filter',S('m3 5 26-1-11 13-1 10-5 2V17z')+P('m3 5 26-1-11 13-1 10-5 2V17z')+O('m7 9 14-1'));
put('SlidersHorizontal',P('M2 7h9M18 6l12-1M2 17l18-1M27 16h3M2 27l5-1M14 26l16-1M11 3v8l7-1V2zM20 12v8l7-1v-8zM7 22v8l7-1v-8z')+O('m11 7 7-1'));
put('Eye',P('M1 17Q15-7 31 15 17 39 1 17z')+P('M13 10q10-3 8 6-1 9-8 5-7-4 0-11')+dot(22,7));put('EyeOff',A.Eye+P('M3 2 29 30'));
put('Lock',lock);put('LockOpen Unlock',S('m6 14 22-1-1 16-22 1z')+P('m6 14 22-1-1 16-22 1zM10 13V7Q11-1 20 3l3 4M16 21v3')+O('m25 4 3-2'));
put('Key KeyRound',P('M10 3q9-1 9 8-1 8-9 8Q0 18 3 9q1-5 7-6M17 17l13 12M22 21l4-4M26 25l4-3')+dot(9,10,2));
put('Shield',shield+O('m11 9 5-2'));put('ShieldCheck',shield+G(tick,'translate(9 8) scale(.5)'));put('ShieldAlert',shield+P('m16 9-1 9')+dot(15,23,1.3));
put('LogOut',P('m14 3-10 1-1 25 11-1')+G(arrow,'translate(11 7) scale(.65)'));put('LogIn',P('m18 3 10 1-1 25-10-1')+G(arrow,'translate(0 7) scale(.65)'));
const cloud=P('M8 12Q4 0 17 3q7 1 8 9 9 1 5 11-1 5-22 5Q-3 25 2 16q1-4 6-4');put('Cloud',cloud+O('m19 7 2 3'));put('CloudOff',cloud+P('M2 2 30 30'));
put('WifiOff',P('M2 10Q16-2 30 8M7 16q9-7 19-2M12 23q4-3 8-1M3 2l27 28')+dot(16,29,1.5));
put('Globe',ring+P('M14 3Q2 16 16 29M18 3q10 14-2 26M3 15l26-2'));
put('Settings',P('m12 2 8 1 1 5 6 1 3 7-4 4v7l-8 3-4-4-6 1-5-6 3-5-1-6 6-2z')+P('M13 11q10-3 9 6-1 7-9 4-6-2 0-10')+dot(27,5));
const grid=P('m4 4 9-1-1 10-9 1zM21 3l8 1-1 9-9-1zM3 22l9-2 1 9-10 1zM21 20l8 1v8l-9 1z')+O('m23 20 6 1');put('LayoutGrid LayoutDashboard',grid);
put('LayoutList',P('m4 4 6-1-1 7-6 1zM15 6l14-1M4 16l6-1-1 7-6 1zM15 19l14-1M3 29l26-1')+O('m24 5 5 0'));
const panel=P('m4 4 25-1-1 25-25 1zM12 4l-1 25')+O('m7 10 2-1');put('PanelLeft',panel);put('PanelRight',G(panel,'translate(32 0) scale(-1 1)'));put('PanelBottom',rotate(panel,-90));
put('Keyboard',P('m3 8 27-2-1 21-26 1zM8 13h2m5-1h2m5 0h2M8 19h2m5-1h2m5 0h2M10 24l13-1')+O('m8 13 2 0'));
// Time.
put('Clock',clock);put('Bell',bell);put('BellOff',bell+P('M3 2 29 30'));put('Calendar CalendarDays',cal+P('m10 18 3-1m7 0h3M10 24h3')+dot(22,23));put('CalendarCheck',cal+G(tick,'translate(10 14) scale(.42)'));
put('CalendarX CalendarX2',cal+G(cross,'translate(10 14) scale(.4)'));put('CalendarClock',G(cal,'translate(-1 -1) scale(.85)')+G(clock,'translate(16 16) scale(.5)'));
put('Timer',clock+P('m11 1 9 0M16 1v3M25 5l3-3'));put('Watch',G(clock,'translate(3 4) scale(.8)')+P('m10 6 1-5 10 1 1 5M10 27l1 4 9-1 1-4'));
put('Inbox',P('m8 3 17-1 5 17-1 10-27 1-1-11zM2 19l9-1 2 5h7l2-6h8')+O('m9 8 12-1'));
// Media.
put('Image ImageIcon',image);put('ImagePlus',image+G(plus,'translate(20 0) scale(.35)'));put('Images',G(image,'translate(5 -1) scale(.85)')+P('M4 9 2 29l21 1'));
put('Camera',P('m3 9 6-1 3-5 10 1 2 4 6 1-1 20-27-1z')+P('M14 12q12-4 10 6-2 10-10 5-6-4 0-11')+dot(6,13,1.3));
put('Video',P('m3 5 17-1-1 24-17 1zM20 12l10-7-1 23-10-7')+O('m7 10 4-1'));
const play=S('m10 4 18 12-19 13z')+P('m10 4 18 12-19 13z')+O('m3 11 2 1M3 23l2-1');put('Play',play);put('PlayCircle',ring+G(play,'translate(8 8) scale(.5)'));put('Pause',P('m7 4 6-1-1 26-6 1zM22 3l5 1-1 25-6-1z')+O('m22 4 5 0'));
put('Youtube',P('M6 5q13-3 22 0 4 14-1 22-14 3-24-1-3-11 3-21z')+G(play,'translate(9 8) scale(.45)'));
const speaker=P('M3 11h7l9-8-1 27-9-8H2z');put('Volume1',speaker+P('M23 10q5 5 0 12')+O('m23 10 2 3'));put('Volume2',A.Volume1+P('M27 5q8 11-1 23'));put('VolumeX',speaker+G(cross,'translate(21 10) scale(.35)'));
const mic=P('M11 5q7-7 11 0l-1 12q-5 7-11 0zM5 15q-2 12 10 12 12 1 12-13M15 27v4M9 31h13');put('Mic',mic+dot(26,3));put('MicOff',mic+P('M2 2 30 30'));
put('Headphones',P('M3 18Q0 0 17 3q14 1 12 15M4 14l7 1-1 14-7-2zM23 15l6-1-1 13-7 2z')+O('m3 20 0 5'));
put('Ear',P('M8 17Q0 5 13 2q18-3 17 13-1 9-11 11-3 8-8 4M12 15q-4-7 4-8 10 0 8 8l-5 5')+O('m11 25 2 2'));
put('AudioLines',P('M3 13v9M9 8v18M16 3v28M23 7v19M29 12v10')+O('m16 3 0 5'));
put('Music',P('m12 24 1-19 17-3-1 23M13 11l16-2M12 24q-4-5-8 0-3 8 5 5zM29 25q-4-5-8-1-4 8 5 5z')+O('m17 5 9-2'));
put('Captions Subtitles',P('m3 5 27-2-1 25-26 1zM7 20l6-1M18 19h7M7 25l17-2')+O('m9 11 4-1'));
put('Tv',screen+P('m10 1 6 3 6-4'));put('Monitor',screen);
put('Clapperboard',P('m2 7 27-5 2 7-28 6zM4 15l25-5-1 19-24 1zM9 6l5 6M19 4l6 6')+O('m10 23 10-1'));
put('Scissors',P('M9 10q-6-2-6 3t6 3q5-1 3-5-1-2-3-1zM9 22q-6 0-5 4t6 2q4-2 2-5-1-1-3-1zM12 12q8 4 17 13M12 21q8-5 17-15')+O('m26 8 3-2'));
put('ListVideo',G(play,'translate(1 1) scale(.55)')+P('m20 5 9-1M20 11l9-1M3 24l26-2M3 30l20-1'));
// Editor.
put('FileText',doc+lines+O('m10 15 5-1'));put('FileCode2',doc+P('m13 14-5 5 5 5M21 13l4 5-5 5')+O('m17 13-2 11'));
const clipboard=P('m9 5-5 1-1 24 26-1-1-24h-6M10 2l12-1v7l-13 1z');put('ClipboardList',clipboard+lines);put('ClipboardCheck',clipboard+G(tick,'translate(8 9) scale(.65)'));put('ClipboardCopy',clipboard+P('m9 13 12-1-1 13-12 1z')+O('m11 17 6-1'));put('ClipboardPaste',clipboard+P('M13 13l13-1-1 16-13 1zM17 18h5'));
// Test on a timer: a narrow answer sheet beside a stopwatch, so it never reads as a done-task clipboard.
put('TimedTest',P('M17.5 12 17 3 4 4l1 24 8-.4')+P('m8 9 6-.2M8 14l4-.1')+S('M22 15q7 0 7 7T22 29q-7 0-7-7T22 15z')+P('M22 15q7 0 7 7T22 29q-7 0-7-7T22 15zM20 11.5h4M22 11.7V15')+O('m22 22 2.4-3'));
put('Copy',P('m7 6 1-4 22 1-1 21h-4M3 10l20-1-1 21-20-1z')+O('m6 14 5-1'));
put('FolderOpen',folder+P('m4 16 27-3-5 15'));put('FolderInput',folder+G(arrow,'translate(9 12) scale(.5)'));
const transfer=P('M16 2q-2 10-1 20M7 14l8 9 9-10M3 23l1 7 25-1v-7')+O('m14 21 1 2');put('Download',transfer);put('Upload',P('M16 23q-2-10-1-20M7 12l8-9 9 8M3 23l1 7 25-1v-7')+O('m14 5 1-2'));
put('Save',P('m4 4 20-1 6 6-1 20-26 1zM9 4l-1 9 15-1V3M8 29l1-10 14-1v11')+O('m17 5 0 5'));
put('Trash2',P('m3 7 27-2M8 7 7 29l19-1 1-22M11 5l1-3 10-1 1 4M13 12l-1 12M21 12l-1 12')+O('m24 5 6 0'));
put('Pencil PenLine',pencil+O('m3 29 8-3'));put('PencilRuler',G(pencil,'translate(0 -2) scale(.7)')+P('m16 20 9-8 6 6-13 13-5-6zM23 15l4 3M18 20l3 3'));
put('Eraser',P('M3 20 19 2l12 10-16 18-7-1zM11 11l11 11M15 30h15')+O('m3 20 5 5'));
put('Highlighter',P('m6 21 13-18 11 9-13 17-7-1zM10 28l-3 3H1l5-6')+O('m1 31 10-1'));
put('Type',P('m3 7 1-4 26-1v5M16 3l-1 27M9 31l13-1')+O('m24 2 6 0'));put('ALargeSmall',P('m2 27 9-24 9 24M5 18l11-1M23 27l4-13 5 12M25 22h5')+O('m5 18 4 0'));
put('AlignLeft',P('m3 5 27-2M3 13l18-1M3 21l25-1M3 29l14-1')+O('m24 3 6 0'));
put('List',P('M10 5l20-1M10 16l20-1M10 28l20-1')+dot(3,5)+dot(3,17,1.5,'#5C47BD')+dot(3,29,1.5,'#5C47BD'));
put('ListChecks',P('m2 5 2 3 4-6M12 6l18-1m-28 13 2 3 4-6M12 19l18-1m-28 12 2 1 4-5M12 29l18-1')+O('m2 5 2 3'));put('ListPlus',A.List+G(plus,'translate(18 17) scale(.45)'));
put('ListOrdered',P('m2 3 3-1-1 7M2 9h5M1 16q6-4 6 0l-6 5h6M10 5l20-1M10 17l20-1M10 28l20-1')+O('m2 27 5 1'));
const table=P('m3 4 27-1-1 26-27 1zM3 12l27-1M12 4l-1 26M21 4l-1 26M3 21l26-1');put('Table Grid3x3',table+O('m4 12 8-1'));
put('Columns3',P('m3 4 27-1-1 26-27 1zM12 4l-1 26M21 4l-1 26')+O('m21 4 9-1'));put('Rows3',rotate(A.Columns3,90));
put('Blocks',P('m2 18 12-1-1 13-12 1zM16 18l14-1-1 13-14 1zM12 2l14-1-1 13-14 1z')+O('m13 2 8-1'));
put('Layers',P('m2 11 14-9 15 7-14 10zM3 19l13 8 14-10M3 26l13 6 13-8')+O('m17 19 7-5'));
put('Link2',P('M14 9Q23-5 30 5t-8 16M18 23Q8 37 2 26-4 17 11 12M10 23 23 9')+O('m17 16 6-7'));
put('Quote',P('m2 5 11-1-1 13-10 9 5-10H2zM19 4l11-1-1 13-10 9 5-10h-5z')+O('m24 15 5 1'));
put('Hash',P('M12 2 7 31M25 1l-5 29M2 12l29-2M1 24l29-2')+O('m23 10 8 0'));
put('SpellCheck',P('m2 18 7-16 8 15M5 12h9')+G(tick,'translate(13 13) scale(.6)'));put('NotebookPen',book+G(pencil,'translate(18 15) scale(.5)'));
put('Newspaper',P('m3 4 22-1-1 26-21 1zM25 11l6-1-1 20H22M8 9l11-1-1 7-11 1zM8 21l11-1M8 26l9-1')+O('m8 9 6-1'));
put('ScrollText',P('M6 6q-5-7-5 0l1 19h23q7-8 4-10h-6V4Q7-3 6 6zM6 6H1M23 16v9M10 10l9-1M10 16l7-1')+O('m10 10 5 0'));
put('HardDrive',P('m7 4 18-1 5 20-1 6-27 1-1-6zM2 23l28-1')+dot(24,26,1.2)+dot(19,26,1.2,'#5C47BD'));
put('Database',P('M3 6q12-10 26-1-1 8-26 1v21q12 8 26-1V5M3 15q13 7 26-1M3 23q13 6 26-1')+O('m8 8 6 1'));
// Money, feedback.
put('Wallet',P('m3 8 25-4-1 25-25 1V8l21-6M28 15l-11 1v8l11-1')+dot(21,20,1.2));
put('Banknote CreditCard',P('m3 7 27-3-1 24-27 1zM3 13l27-2')+P('m7 21 7-1')+O('m22 20 4-1'));
put('BarChart2 BarChart3',chart+P('m8 22 1-9 5-1v10zM20 21l1-17 5-1v18z')+O('m21 4 5-1'));
put('TrendingUp LineChart',chart+P('m7 22 7-9 6 5 10-15M22 3h8v8')+O('m26 7 4-4'));put('TrendingDown',chart+P('m7 8 7 9 6-5 10 13M22 25h8v-8')+O('m26 21 4 4'));
put('Activity',P('M1 17l7-1 5-14 6 28 4-14 8-1')+O('m28 15 3 0'));put('HeartPulse',heart+G(A.Activity,'translate(6 7) scale(.65)'));
put('Gauge',P('M4 27Q-4 4 16 2q21 0 13 25zM16 18l9-11')+dot(16,18,2)+P('m7 10 2 2M16 5v3M25 18h3'));
put('Percent',P('M7 3q7-2 6 5-2 6-7 2-4-3 1-7M23 21q7-2 6 5-2 6-7 2-4-3 1-7M4 29 29 2')+O('m25 6 4-4'));
put('ShoppingBag',bag+O('m12 17 8-1'));put('Gift',P('m3 13 27-2-1 19-26 1zM1 8l31-2-1 7-30 1zM16 8l-1 22M15 7Q-1-1 9 1q6 0 6 6 8-12 12-6 3 6-12 6')+O('m16 13-1 17'));
put('Info',ring+P('M16 14l-1 10')+dot(16,9,1.2));put('AlertCircle CircleAlert',ring+P('M16 8l-1 10')+dot(15,24,1.3));put('HelpCircle CircleHelp',ring+P('M10 11q3-8 10-3t-5 10v3')+dot(15,25,1.2));put('AlertTriangle',S('m15 3 15 25-28 1z')+P('m15 3 15 25-28 1zM15 12v7')+dot(15,24,1.3)+O('m26 4 3-2'));
put('Star',star+O('m24 4 3-2'));put('Sparkle Sparkles',P('M16 1q0 14 15 14-15 1-16 16Q16 17 1 16 15 15 16 1z')+O('m26 3 0 5M23 6h6'));
put('Flame',flame);put('Zap',S('m19 1-16 18h12l-3 12L30 12H18z')+P('m19 1-16 18h12l-3 12L30 12H18z')+O('m4 26-2 3'));
const sun=G(ring,'translate(8 8) scale(.5)')+P('M16 1v3M28 4l-3 4M31 16h-4M27 28l-3-3M15 32v-4M3 28l4-4M1 16h4M4 4l3 3');put('Sun',sun+O('m28 4-3 4'));put('Sunrise',G(sun,'translate(0 9) scale(1 .7)')+P('M1 29l30-1'));
put('Moon',S('M23 2Q4 13 26 24 13 36 4 24-7 7 23 2z')+P('M23 2Q4 13 26 24 13 36 4 24-7 7 23 2z')+dot(28,6));
put('Target',ring+G(ring,'translate(7 7) scale(.55)')+dot(16,16,2));put('Compass',ring+P('m21 8-3 12-11 5 4-13z')+O('m21 8-3 12'));
const trophy=P('m8 3 18-1-1 16q-8 12-16 0zM8 7 2 8q0 11 8 9M26 6h5q2 10-6 11M17 23v7M9 31l16-1');put('Trophy',trophy+O('m15 8 4-1'));put('Award',G(ring,'translate(4 0) scale(.75)')+P('m8 21-3 10 8-4 5 4 5-11')+G(star,'translate(10 5) scale(.35)'));
put('Rocket',P('M10 20Q5 8 28 1q6 19-11 23zM8 15l-6 1 1 11 9-3M23 18l5 3-5 9-5-7M8 26l-6 5')+P('M19 7q7-1 5 5-4 5-7 0z')+O('m5 28-3 3'));
put('Lightbulb',P('M10 22Q-4 7 12 2q18-3 17 10-1 6-8 10v6l-10 1zM12 31l8-1M14 24l-1-12 7 1-3 11')+O('m28 3 3-2'));
put('PartyPopper',P('m4 17-3 14 17-5zM4 17l14 9M13 10q-3-6 3-8M21 17q1-7 9-8M20 4l3 5M26 23l5 2')+dot(27,4)+dot(8,7,1.4,'#5C47BD'));
// Learning and subject-specific glyphs.
put('BookOpen',book);put('BookOpenCheck',book+G(tick,'translate(17 17) scale(.45)'));put('BookMarked',book+P('m21 3-1 12 4-3 3 2V3'));
put('Library',P('m3 3 6-1-1 28-6 1zM12 3l6-1-1 28-6 1zM21 5l6-2 5 24-6 2z')+O('m4 8 4-1'));
put('GraduationCap',P('m1 11 15-9 15 7-15 10zM7 15l-1 9q9 9 20-1l-1-9M30 10v17')+O('m30 24 0 3'));
put('Dumbbell',P('M4 11v10M9 7l-1 18M24 7l-1 18M28 11v10M9 16l14-1')+O('m15 6 2-3M20 7l2-2'));
put('Languages',P('m2 7 17-2M10 2v4M6 10q2 10 12 13M16 8Q11 22 2 24M18 30l7-18 7 17M21 24h9')+O('m4 6 6-1'));
put('Calculator',P('m5 3 23-1-1 28-23 1zM9 7l14-1-1 7-14 1zM9 19h2m8-1h3M9 25h2m8-1h3')+O('m9 7 5-1'));
put('Sigma',P('m28 4-22 1 12 11L4 30l24-1')+O('m23 4 5 0'));
put('Atom',P('M3 7q10-10 23 11 10 19-8 10Q-3 20 3 7zM28 5q-10-9-23 15-6 14 9 7 18-11 14-22z')+dot(16,16,2.3));
put('Dna',P('M7 2q22 9 9 15T8 31M25 1Q3 10 16 18t8 13M9 6l14-1M9 12l13-1M10 22l12-1M9 27l14-1')+O('m11 22 8-1'));
put('FlaskConical',S('m11 3 11-1-1 13 10 13-28 2 9-15z')+P('m11 3 11-1M12 3v12L3 30l28-2-10-13V3M8 22l17-1')+dot(18,25,1.3));
put('Microscope',P('m13 2 10 3-6 16-9-4zM10 6l8 3M14 23l-6-2M23 12q14 15-1 17H3M12 29v-5')+O('m8 17 4 1'));
put('Brain',P('M15 5Q9-3 5 5 0 6 3 14-3 21 4 25 7 34 15 28V5q6-7 11 0 8 0 4 10 6 6-1 11-2 9-14 2M8 8q-2 5 3 7M4 24q8 1 5-7M24 7q4 5-2 8M29 24q-9 2-7-7')+dot(27,3));
put('Cpu',P('m6 6 21-1-1 22-21 1zM11 11l11-1-1 12-11 1zM11 1v5m9-5v5M11 28v4m9-4v4M1 11h5M1 21h5M27 11h5m-5 9h5')+O('m20 1 0 5'));
put('Palette',P('M15 2q17-2 16 12-1 8-8 6-9-3-6 5 3 9-8 6Q-6 24 3 8q4-6 12-6z')+dot(10,10,2)+dot(20,8,2,'#5C47BD')+dot(6,20,2,'#5C47BD'));
put('Pipette',P('m18 2 12 11-5 5-3-3-13 15-7 1 1-8 15-13-4-3z')+O('m3 31 6-1'));
put('Puzzle',P('M3 3h9q-3 9 4 8t3-8h10v10q-8-4-8 3t8 3v10H18q5-8-2-8t-4 8H2V18q8 4 8-3t-7-3z')+O('m3 3 6 0'));
put('Leaf',leaf+dot(29,3,1.3));put('Flower2',P('M16 6Q9-3 5 5q-3 6 3 10-11 5-4 12 6 5 12-2 8 10 14 1 4-6-6-11 10-7 3-12-6-5-11 3z')+dot(16,16,3));
put('Cat',P('M5 12 3 1l10 7h7l9-7-1 13q9 17-12 17Q-3 31 5 12M8 19h1m14-1h1M13 23l4 2 3-3M4 24l-4-1M28 24l4-2')+dot(17,25,1.1));
put('Rabbit',P('M10 13Q0-4 8 1q6 3 7 10 9-18 12-10 1 6-6 13 16 20-6 18Q-2 30 10 13M10 22h1m11 0h1')+dot(16,26,1.5));
put('Fish',P('M23 9Q9-3 1 15q9 19 22 9l8 6-1-27zM12 6q8 11 0 22')+dot(7,14,1.4));
put('Bird',P('M3 26q11 0 13-13Q17-1 28 5l4 7-7 1Q25 28 5 30zM17 17q-8-12-14-7 2 12 12 14')+dot(25,8,1.1));
put('Turtle',P('M5 12q0-15 17-10 7 3 6 13l-24 1zM5 16l-3 6 5 1 4-5M22 16l2 6 5-1-3-5M28 7q9-5 4 6M11 6l7-2 5 7-5 4-8-2z')+O('m13 6 5-2'));
put('Bug',P('M9 11q-1-14 9-9 6 1 4 9M6 13q13-6 21 1l-1 11q-7 12-19-1zM16 11l-1 19M5 15 1 11M6 22l-5 1M8 28l-5 4M27 15l5-5M27 22l5 1M25 28l5 4')+dot(24,5));
put('Ghost',S('M4 30V12Q5-4 21 2q9 3 8 14l-1 14-6-4-6 5-5-5z')+P('M4 30V12Q5-4 21 2q9 3 8 14l-1 14-6-4-6 5-5-5z')+dot(12,13,1.5,'#5C47BD')+dot(22,12,1.5,'#5C47BD')+O('m13 21 6-1'));
put('Laugh',ring+P('m8 11 4-1m8 0h4M7 17q9 16 19-1z')+O('m14 24 5-1'));
put('ExternalLink',P('M15 5 6 6 4 28l23-1 1-11M19 3l10 1-1 9M29 4 15 17')+O('m13 22 4-2'));
put('GalleryVerticalEnd',P('m3 12 27-1-1 20-27-1zM5 6l23-1M8 1l17-1M7 25l7-7 6 5 5-6 4 6')+dot(8,17,1.5));
put('ToggleLeft',P('M9 6q-10 1-8 13 1 10 17 8 14 2 13-13-1-10-22-8z')+P('M8 11q9-2 8 5-1 8-8 5-6-3 0-10')+O('m23 15 4-1'));
put('ToggleRight',G(A.ToggleLeft,'translate(32 0) scale(-1 1)'));
put('Share Share2',P('M9 14 24 6M9 19l14 8M6 11q7-2 6 5-1 7-7 5-6-2 1-10M24 2q7-2 7 4-1 7-7 4-6-2 0-8M24 23q7-2 7 4-1 7-7 4-6-2 0-8')+O('m11 13 3-1'));
put('Banknote',P('m3 7 27-3-1 24-27 1zM7 11l3-1M24 23l3-1')+P('M14 10q10-3 8 7-1 10-8 5-5-4 0-12')+O('m17 13-1 7'));
put('BoxSelect',P('M5 11l1-7 7-1M20 3l9 1-1 7M28 20l-1 9-7 1M12 29l-9-1 1-8')+O('m5 5 2-1'));
put('Turtle',P('M5 15Q4 1 17 3q10 0 10 13l-23 1zM6 18l-2 6 5-1 3-6M21 18l3 5 4-1-3-5M27 9q6-3 4 3l-4 2M12 6l6-1 5 7-5 4-8-3z')+O('m12 6 6-1'));
const inventory=JSON.parse(fs.readFileSync(__dirname+'/inventory.json','utf8'));
const missing=inventory.filter(x=>!A[x.name]).map(x=>x.name);if(missing.length){console.error('MISSING:',missing.join(' '));process.exit(2)}
// Fit stroked artwork inside the 32px viewport (validated through strokeWidth 3).
const safeTransforms={
  "Layers": "translate(1.6 1.6) scale(.9)",
  "ArrowLeftRight": "translate(1.02642 0.96792) scale(0.93585)",
  "ArrowRightLeft": "translate(1.02642 0.96792) scale(0.93585)",
  "ArrowUpDown": "translate(1.08491 1.02642) scale(0.93585)",
  "CheckCheck": "translate(0.62157 4.20784) scale(0.97255)",
  "Delete": "translate(1.21538 0.26154) scale(0.95385)",
  "Loader2": "translate(1.75000 0.12500) scale(1.00000)",
  "MousePointer2": "translate(-1.16923 0.26154) scale(0.95385)",
  "MousePointerClick": "translate(-1.16923 0.26154) scale(0.95385)",
  "Repeat": "translate(1.65672 1.19403) scale(0.92537)",
  "RotateCcw": "translate(-0.74498 -0.30924) scale(0.99598)",
  "RotateCw": "translate(0.87349 -0.30924) scale(0.99598)",
  "Shuffle": "translate(0.26154 1.21538) scale(0.95385)",
  "Undo2": "translate(-0.74498 -0.30924) scale(0.99598)",
  "Cloud": "translate(1.74000 2.30364) scale(0.90182)",
  "CloudOff": "translate(1.74000 1.57091) scale(0.90182)",
  "Eye": "translate(1.19403 1.19403) scale(0.92537)",
  "EyeOff": "translate(1.19403 1.19403) scale(0.92537)",
  "Home": "translate(-1.50000 0.50000) scale(1.00000)",
  "LockOpen": "translate(-0.04706 0.62157) scale(0.97255)",
  "MessagesSquare": "translate(0.85496 0.32252) scale(0.94656)",
  "Share": "translate(0.78598 0.72878) scale(0.91513)",
  "Share2": "translate(0.78598 0.72878) scale(0.91513)",
  "Unlock": "translate(-0.04706 0.62157) scale(0.97255)",
  "UserCheck": "translate(0.74701 -0.05578) scale(0.98805)",
  "UserPlus": "translate(0.74900 -0.18474) scale(0.99598)",
  "Users": "translate(-0.49200 0.19000) scale(0.99200)",
  "UsersRound": "translate(-0.49200 0.19000) scale(0.99200)",
  "Bell": "translate(-1.08661 0.25591) scale(0.97638)",
  "BellOff": "translate(-0.59843 0.25591) scale(0.97638)",
  "Calendar": "translate(-0.73016 1.23810) scale(0.98413)",
  "CalendarCheck": "translate(-0.73016 1.23810) scale(0.98413)",
  "CalendarClock": "translate(0.44173 2.01504) scale(0.93233)",
  "CalendarDays": "translate(-0.73016 1.23810) scale(0.98413)",
  "CalendarX": "translate(-0.73016 1.23810) scale(0.98413)",
  "CalendarX2": "translate(-0.73016 1.23810) scale(0.98413)",
  "Inbox": "translate(1.21538 0.73846) scale(0.95385)",
  "Timer": "translate(0.43945 1.22656) scale(0.96875)",
  "Watch": "translate(1.36754 1.19403) scale(0.92537)",
  "AudioLines": "translate(0.25397 -0.73016) scale(0.98413)",
  "Clapperboard": "translate(0.26154 0.73846) scale(0.95385)",
  "Ear": "translate(-0.25468 0.73221) scale(0.92884)",
  "Mic": "translate(1.08712 0.73485) scale(0.93939)",
  "MicOff": "translate(0.96970 0.73485) scale(0.93939)",
  "Tv": "translate(1.19403 2.11940) scale(0.92537)",
  "Volume2": "translate(0.25969 0.13953) scale(0.96124)",
  "ALargeSmall": "translate(0.26866 2.11940) scale(0.92537)",
  "Blocks": "translate(1.65672 1.19403) scale(0.92537)",
  "ClipboardCheck": "translate(0.73846 1.21538) scale(0.95385)",
  "ClipboardCopy": "translate(0.73846 1.21538) scale(0.95385)",
  "ClipboardList": "translate(0.73846 1.21538) scale(0.95385)",
  "ClipboardPaste": "translate(0.73846 1.21538) scale(0.95385)",
  "Database": "translate(1.19403 1.42537) scale(0.92537)",
  "Eraser": "translate(-0.73016 0.25397) scale(0.98413)",
  "FolderOpen": "translate(-0.73016 -0.23810) scale(0.98413)",
  "HardDrive": "translate(1.21538 0.26154) scale(0.95385)",
  "Hash": "translate(1.19403 1.19403) scale(0.92537)",
  "Highlighter": "translate(1.21538 -0.21538) scale(0.95385)",
  "Link2": "translate(1.80986 2.19190) scale(0.87324)",
  "ListChecks": "translate(0.73846 0.26154) scale(0.95385)",
  "ListOrdered": "translate(1.21538 1.69231) scale(0.95385)",
  "Newspaper": "translate(-0.73016 -0.23810) scale(0.98413)",
  "PencilRuler": "translate(0.61439 1.52952) scale(0.91513)",
  "ScrollText": "translate(1.21815 3.61197) scale(0.95753)",
  "Trash2": "translate(-0.23810 1.23810) scale(0.98413)",
  "Type": "translate(0.26154 0.26154) scale(0.95385)",
  "Activity": "translate(1.19403 1.19403) scale(0.92537)",
  "Gauge": "translate(0.50000 2.37879) scale(0.93939)",
  "Gift": "translate(1.59155 2.90141) scale(0.87324)",
  "ShoppingBag": "translate(-0.53333 0.62157) scale(0.97255)",
  "Award": "translate(1.45019 0.38123) scale(0.95019)",
  "Flame": "translate(0.38168 0.26336) scale(0.94656)",
  "HeartPulse": "translate(0.96442 1.42884) scale(0.92884)",
  "Lightbulb": "translate(0.03731 1.19403) scale(0.92537)",
  "Moon": "translate(1.66865 0.25397) scale(0.98413)",
  "PartyPopper": "translate(1.19403 0.73134) scale(0.92537)",
  "Rocket": "translate(1.36754 1.19403) scale(0.92537)",
  "Sparkle": "translate(1.19403 1.19403) scale(0.92537)",
  "Sparkles": "translate(1.19403 1.19403) scale(0.92537)",
  "Star": "translate(1.19403 0.73134) scale(0.92537)",
  "Sun": "translate(1.62319 1.17391) scale(0.89855)",
  "Sunrise": "translate(1.19403 -3.02799) scale(0.92537)",
  "Trophy": "translate(0.26426 0.44106) scale(0.94297)",
  "Zap": "translate(1.19403 1.19403) scale(0.92537)",
  "Atom": "translate(0.80392 -0.22941) scale(0.97255)",
  "Bird": "translate(-0.69231 0.20192) scale(0.95385)",
  "Brain": "translate(1.79167 2.16840) scale(0.86111)",
  "Bug": "translate(1.33333 1.50000) scale(0.88889)",
  "Calculator": "translate(0.73846 0.26154) scale(0.95385)",
  "Cat": "translate(2.02817 2.02817) scale(0.87324)",
  "Cpu": "translate(1.17391 1.17391) scale(0.89855)",
  "Dna": "translate(1.19403 1.19403) scale(0.92537)",
  "Fish": "translate(1.19403 0.73134) scale(0.92537)",
  "FlaskConical": "translate(-0.73016 0.25397) scale(0.98413)",
  "Flower2": "translate(0.96442 1.48689) scale(0.92884)",
  "GalleryVerticalEnd": "translate(1.62319 2.07246) scale(0.89855)",
  "Ghost": "translate(0.95421 1.74908) scale(0.90842)",
  "GraduationCap": "translate(1.19403 2.00373) scale(0.92537)",
  "Languages": "translate(0.26866 1.19403) scale(0.92537)",
  "Library": "translate(0.26866 0.73134) scale(0.92537)",
  "NotebookPen": "translate(-1.74096 0.12651) scale(0.99598)",
  "Palette": "translate(2.38214 1.16429) scale(0.88571)",
  "Pipette": "translate(0.73846 0.26154) scale(0.95385)",
  "Rabbit": "translate(2.63255 3.20470) scale(0.83221)",
  "ToggleLeft": "translate(1.52574 0.95588) scale(0.91176)",
  "ToggleRight": "translate(1.29779 0.95588) scale(0.91176)",
  "Turtle": "translate(-1.75000 2.62500) scale(1.00000)"
};
for (const [name, transform] of Object.entries(safeTransforms)) A[name]=G(A[name], transform);
const data=inventory.map(x=>({name:x.name,svg:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="#5C47BD" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">'+A[x.name]+'</svg>'}));
fs.writeFileSync(__dirname+'/glyphs.json',JSON.stringify(data));console.log(JSON.stringify({count:data.length,source:'original Loop drawing grammar',libraryGeometry:false}));
