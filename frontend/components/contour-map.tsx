// The map behind the landing page's hero and an empty chat. The lines are a finished drawing in
// public/contours.svg, one for a wide screen and one for a tall one: <use> keeps them out
// of the page's HTML, and they still take their colours from our theme.

// The folders named on the wide drawing, at the top of their hills. They belong to the
// landing page's example repo, so a real repo's chat doesn't show them.
const SUMMITS = [
  { x: 1195.2, y: 143.2, name: "backend/src/workflows" },
  { x: 432, y: 558.5, name: "backend/src/nodes" },
  { x: 100.8, y: 680.2, name: "prisma" },
];

export function ContourMap({ names = false }: { names?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 *:size-full"
    >
      <svg className="sm:hidden">
        <use href="/contours.svg#tall" />
      </svg>
      <svg
        viewBox="0 0 1440 716"
        preserveAspectRatio="xMidYMid slice"
        className="max-sm:hidden"
      >
        <use href="/contours.svg#wide" />
        {names &&
          SUMMITS.map(({ x, y, name }) => (
            // In one column, the names would lie under the text
            <g key={name} className="max-lg:hidden">
              <path
                d={`M${x - 3} ${y}h6M${x} ${y - 3}v6`}
                stroke="var(--muted-foreground)"
              />
              {/* The outline in the page's colour keeps the lines off the letters */}
              <text
                x={x + 8}
                y={y + 16}
                fontSize="11"
                fill="var(--muted-foreground)"
                stroke="var(--background)"
                strokeWidth="4"
                strokeLinejoin="round"
                paintOrder="stroke"
                className="font-mono"
              >
                {name}
              </text>
            </g>
          ))}
      </svg>
    </div>
  );
}
