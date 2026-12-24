// The Orbit360 mark from the approved design: a globe whose land drifts past, under a saffron ring
// with a dot that goes round it. Two copies are drawn, a moving one and a still one; CSS shows the
// still one to readers who ask for reduced motion (SMIL animation cannot be paused from CSS).

const land = (cy: number) =>
  `M12 ${cy - 5}C15 ${cy - 10} 27 ${cy - 11} 34 ${cy - 7}C36.5 ${cy - 5} 35 ${cy - 2} 32.5 ${cy - 1.5}C31 ${cy - 1} 31 ${cy + 2} 29.5 ${cy + 3}` +
  `C28.5 ${cy + 1.5} 27.5 ${cy} 26 ${cy}C25 ${cy + 2} 23.5 ${cy + 5} 22.8 ${cy + 6.5}C21.8 ${cy + 4.5} 20.8 ${cy + 1.5} 19.5 ${cy}` +
  `C17.5 ${cy - 0.5} 15 ${cy + 1} 13 ${cy}Z M30 ${cy + 5}c1.5-.5 3 .3 3.5 1.2-1.2.4-2.6.2-3.5-1.2z M36 ${cy - 5}c.8.5.8 1.6.2 2.4-.4-.8-.6-1.6-.2-2.4z` +
  ` M10 ${cy + 1}c2 0 4 2 4 5s-2 5-3 6c-1-3-2-7-1-11z`;

function Mark({ id, book, moving }: { id: string; book: boolean; moving: boolean }) {
  const cy = book ? 16.5 : 24, gr = book ? 11 : 13, rx = book ? 20 : 21, ry = book ? 6 : 6.5;
  const x0 = 24 - rx, x1 = 24 + rx, A = `A${rx} ${ry} 0 0`;
  const front = `M${x0} ${cy}${A} 0 ${x1} ${cy}`, back = `M${x0} ${cy}${A} 1 ${x1} ${cy}`, full = `${front}${A} 0 ${x0} ${cy}`;
  const L = land(cy);
  const dot = (isFront: boolean) => moving ? (
    <circle r="2.7" fill="#FBB12E">
      <animate attributeName="opacity" values={isFront ? '1;0' : '0;1'} keyTimes="0;0.5" calcMode="discrete" dur="6s" repeatCount="indefinite" />
      <animateMotion dur="6s" repeatCount="indefinite" path={full} />
    </circle>
  ) : isFront ? <circle cx={x1} cy={cy} r="2.7" fill="#FBB12E" /> : null;
  const lines = (s: number) => [0, 3, 6].map(d => `M${24 + s * 16.5} ${32.2 + d}Q${24 + s * 10} ${30.6 + d} ${24 + s * 3} ${33.2 + d}`).join('');
  return (
    <>
      <defs>
        <clipPath id={`c${id}`}><circle cx="24" cy={cy} r={gr} /></clipPath>
        <radialGradient id={`g${id}`} cx=".35" cy=".3" r=".8">
          <stop offset="0" stopColor="#6FB0FF" /><stop offset=".6" stopColor="#2F80ED" /><stop offset="1" stopColor="#1B5CC4" />
        </radialGradient>
      </defs>
      {book && (
        <>
          <path d="M1.5 30.5Q13 28.2 24 32.5Q35 28.2 46.5 30.5L45.5 43.5Q35 41.6 24 46.5Q13 41.6 2.5 43.5Z" fill="#2F80ED" />
          <path d="M4 28.6Q14.5 26 24 30.2L24 43.6Q14.5 39.6 4.8 41.6Z" fill="#F7FAFF" />
          <path d="M44 28.6Q33.5 26 24 30.2L24 43.6Q33.5 39.6 43.2 41.6Z" fill="#DCE7FA" />
          <path d={`${lines(-1)}${lines(1)}`} fill="none" stroke="#9DB7E6" strokeWidth="1" strokeLinecap="round" />
          <path d="M24 30.2V43.6" stroke="#9DB7E6" strokeWidth=".9" />
        </>
      )}
      <g transform={`rotate(-15 24 ${cy})`}><path d={back} fill="none" stroke="#FBB12E" strokeWidth="2.4" />{dot(false)}</g>
      <circle cx="24" cy={cy} r={gr} fill={`url(#g${id})`} />
      <g clipPath={`url(#c${id})`}>
        <g>
          {moving && <animateTransform attributeName="transform" type="translate" values="0 0;-26 0" dur="16s" repeatCount="indefinite" />}
          <path d={L} fill="#fff" />
          <g transform="translate(26 0)"><path d={L} fill="#fff" /></g>
        </g>
      </g>
      <g transform={`rotate(-15 24 ${cy})`}><path d={front} fill="none" stroke="#FBB12E" strokeWidth="2.4" strokeLinecap="round" />{dot(true)}</g>
    </>
  );
}

export function OrbitMark({ size = 40, book = false, id }: { size?: number; book?: boolean; id: string }) {
  return (
    <span className="omark" style={{ width: size, height: size }} aria-hidden="true">
      <svg className="omark-move" width={size} height={size} viewBox="0 0 48 48"><Mark id={`${id}m`} book={book} moving /></svg>
      <svg className="omark-still" width={size} height={size} viewBox="0 0 48 48"><Mark id={`${id}s`} book={book} moving={false} /></svg>
    </span>
  );
}
