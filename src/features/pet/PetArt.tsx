import type { Category, Item } from "../../shared/game";

// All layers use the original room's coordinates. The store knows only an
// asset key and a slot. The renderer owns the geometry, palette and draw order.
const frames: Record<Category, string> = {
  coat: "0 0 220 210",
  hat: "88 284 555 490",
  neck: "175 709 423 309",
  clothes: "118 715 460 352",
  room: "530 967 464 330",
};
const coats: Record<string, string[]> = {
  ginger: ["#ffcc85", "#ec8738", "#fff1d2"],
  silver: ["#d2c8bc", "#a59b99", "#fff9ef"],
  smoke: ["#857875", "#625556", "#aa9790"],
  cream: ["#ffe7bf", "#eec894", "#fff4df"],
  tuxedo: ["#534b49", "#393539", "#fff6e8"],
  tabby: ["#d4aa87", "#a37255", "#efd3b2"],
};

function Kitten({ art }: { art: string }) {
  const [fur, spot, belly] = coats[art];
  return (
    <g
      stroke="#865237"
      strokeOpacity=".40"
      strokeWidth="3"
      strokeLinejoin="round"
    >
      <path
        fill={fur}
        d="M92 179Q51 206 25 174C-3 138 24 108 42 129C54 141 32 162 76 150Z"
      />
      <path
        fill={spot}
        stroke="none"
        d="M15 151Q32 132 46 145Q48 163 66 155L71 184Q19 199 15 151"
      />
      <path
        fill={fur}
        d="M90 95Q45 125 60 171Q61 197 96 190Q113 203 134 191Q170 200 162 181Q183 142 147 99Z"
      />
      <path
        fill={belly}
        stroke="none"
        d="M126 104Q91 125 103 170L91 187Q113 198 133 188Q169 197 158 178Q169 125 148 105Z"
      />
      <path
        stroke="none"
        fill={spot}
        d="M84 107Q47 141 66 165Q97 159 99 118Z"
      />
      <path
        fill="none"
        strokeLinecap="round"
        d="M110 160Q106 179 98 190M136 167L133 190M151 167Q144 180 155 185"
      />
      <g transform="rotate(-13 121 75)">
        <path
          fill={art === "tuxedo" ? belly : fur}
          d="M61 79Q42 35 64 12Q71 5 102 30Q126 23 144 32Q180 2 185 26L181 71Q203 114 142 119Q59 127 61 79Z"
        />
        <path
          stroke="none"
          fill={spot}
          d="M61 79Q44 32 66 13L103 31L121 27Q115 93 71 102Z"
        />
        <path
          stroke="none"
          fill={spot}
          d="M133 29L145 33Q188 -5 182 46L180 70L185 86Q146 86 133 29"
        />
        <path
          fill="#f3a488"
          stroke="none"
          d="M65 49Q57 11 88 34ZM158 37Q182 11 175 56Z"
        />
        <path
          fill={belly}
          stroke="none"
          d="M86 103Q114 98 131 65Q151 91 184 90Q175 118 130 118Q94 116 86 103"
        />
        {art === "tabby" && (
          <path
            fill={spot}
            stroke="none"
            d="M101 33q23 46 15-3l8-2q13 48 11 2L117 27Z"
          />
        )}
        {[98, 157].map((x) => (
          <g key={x}>
            <ellipse
              cx={x}
              cy="77"
              rx="17"
              ry="17"
              fill="#fffcf6"
              stroke="none"
            />
            <circle cx={x + 3} cy="76" r="13.5" fill="#291e19" stroke="none" />
            <circle cx={x + 8} cy="69" r="4.3" fill="white" stroke="none" />
          </g>
        ))}
        <path d="M121 84q7-6 14 0l-7 6Z" fill="#bd5c40" stroke="#9e472c" />
        <path
          d="M116 92q6 7 12-3q4 8 11 2"
          fill="none"
          stroke="#9e472c"
          strokeLinecap="round"
        />
        <path
          d="M83 94l-30 6m29-1-24 10m119-21 25-2m-26 8 24 3"
          fill="none"
          strokeOpacity=".8"
          strokeLinecap="round"
        />
      </g>
    </g>
  );
}

function Scarf() {
  return (
    <path
      fill="#71894c"
      d="M248 789Q404 813 520 742Q538 732 533 764Q554 798 515 835Q502 859 437 871L422 971Q411 1023 392 984Q379 1008 370 979Q347 1000 340 969Q292 1007 352 871Q212 845 248 789Z"
    />
  );
}
function Coat({ art }: { art: string }) {
  const [fur, spot, belly] = coats[art];
  return (
    <>
      <path
        fill={belly}
        d="M197 926Q100 963 89 843Q83 762 151 762Q211 765 180 809Q145 868 225 872Z"
      />
      <path
        fill={fur}
        d="M91 825Q129 800 169 822Q154 885 222 871L199 924Q88 967 91 825"
      />
      <path
        fill={spot}
        d="M124 911Q120 873 170 864L209 880L197 924Q140 952 124 911"
      />
      <path
        fill={belly}
        d="M221 841L429 774L512 824Q556 882 482 1023Q530 1096 431 1084Q353 1103 328 1034L306 1042Q324 1095 218 1085Q181 1085 190 1041Q127 906 221 841Z"
      />
      <path
        fill={fur}
        d="M230 839L322 856Q246 975 266 1028L191 1047Q134 896 230 839M522 851Q544 886 486 1017Q422 990 481 911Z"
      />
      <path
        fill={spot}
        d="M239 822Q317 884 241 971Q221 1009 176 1010Q149 903 239 822M491 959Q526 899 526 868Q507 941 491 959"
      />
      <path
        d="M415 1017q-2 23 11 36q11 17 2 29"
        stroke="#8d6949"
        opacity=".45"
        strokeWidth="7"
        fill="none"
      />
      <path
        fill={spot}
        d="M136 609Q120 552 254 577L194 699Q145 669 136 609M388 515Q469 373 503 561Z"
      />
      <path
        fill="#fda48c"
        d="M148 617Q146 583 218 599L183 665ZM412 517Q459 418 477 534Z"
      />
      <path
        fill={belly}
        d="M214 730Q235 594 366 570Q507 538 549 681Q544 791 302 804Q218 796 214 730Z"
      />
      <path
        fill={art === "tuxedo" ? spot : fur}
        d="M207 724Q230 604 343 573Q368 706 260 762Q219 758 207 724Z"
      />
      <path fill={spot} d="M359 568Q505 528 549 692L537 719Q402 642 359 568" />
      {art === "tabby" && (
        <path fill={spot} d="M291 596q71 110 16-9l19-9q49 109 14-7Z" />
      )}
      {[
        [312, 686],
        [458, 636],
      ].map(([x, y]) => (
        <g key={x}>
          <circle fill="#fffdf8" cx={x} cy={y} r="37" />
          <ellipse
            fill="#170f0b"
            cx={x + 7}
            cy={y - 4}
            rx="29"
            ry="32"
            transform={`rotate(-19 ${x} ${y})`}
          />
          <circle fill="white" cx={x + 16} cy={y - 19} r="6" />
        </g>
      ))}
      <path
        stroke="#991e10"
        strokeWidth="6"
        fill="#f5896e"
        d="M382 675Q421 643 405 683Z"
      />
      <path
        fill="none"
        stroke="#8e2212"
        strokeWidth="5"
        strokeLinecap="round"
        d="M375 704Q399 729 406 683Q432 718 438 685"
      />
      <path
        fill="none"
        stroke="#9e5532"
        strokeWidth="7"
        strokeLinecap="round"
        d="M272 743L201 789M288 754L237 812M302 762L258 825M508 660L592 645M518 673L578 677M519 688L568 699"
      />
      <Scarf />
    </>
  );
}

const hats: Record<string, string[]> = {
  santa: ["#d64236", "#fffaf0"],
  berry: ["#bd5679", "#f097a1"],
  sky: ["#739ad4", "#badcf4"],
  pine: ["#44886a", "#95c795"],
  lilac: ["#9c7bc3", "#edc8ef"],
  night: ["#424985", "#a8bef1"],
};
function Star() {
  return (
    <path
      fill="#ffda67"
      stroke="#f6af42"
      strokeWidth="4"
      strokeLinejoin="round"
      d="M0-44L13-16L45-13L22 9L28 42L0 25L-29 42L-22 9L-45-13L-13-16Z"
    />
  );
}
function Hat({ art }: { art: string }) {
  const santa = art === "santa" || art === "night";
  const [main, trim] = hats[art] ?? hats.sky;
  return (
    <>
      {santa ? (
        <>
          <path
            fill={main}
            d="M191 705C122 515 226 247 416 353Q497 377 548 445Q463 424 395 515Q528 539 519 629Q351 435 191 705"
          />
          <path
            fill="#421b32"
            opacity=".22"
            d="M294 523Q396 400 510 424Q443 426 395 515Z"
          />
          <circle fill="#f3e5d7" cx="538" cy="447" r="54" />
          <circle fill={trim} cx="534" cy="438" r="51" />
        </>
      ) : (
        <>
          <path
            fill={main}
            d="M181 685C94 536 278 406 405 498Q507 515 520 627Q358 431 181 685"
          />
          <circle fill={trim} cx="254" cy="501" r="78" />
          <path
            fill={main}
            d="M172 640Q187 482 402 499Q496 513 519 624L201 704Z"
          />
          <path
            d="M202 598Q205 555 238 536M270 555Q284 525 308 520M343 528Q362 512 377 513"
            fill="none"
            stroke={trim}
            opacity=".55"
            strokeLinecap="round"
            strokeWidth="12"
          />
        </>
      )}
      <path
        fill={trim}
        d="M182 733Q139 662 198 590C280 484 483 472 525 590Q539 629 512 624Q452 522 307 600Q218 647 215 737Q212 757 182 733Z"
      />
      <path
        d="M185 705Q190 567 364 536"
        fill="none"
        stroke="white"
        strokeLinecap="round"
        strokeWidth="13"
        opacity=".5"
      />
      {(art === "berry" || art === "lilac") && (
        <g transform="translate(297 573)">
          <Flower />
        </g>
      )}
      {(art === "pine" || art === "night") && (
        <g transform="translate(258 563) rotate(-17)">
          <Star />
        </g>
      )}
    </>
  );
}
function Flower() {
  return (
    <g>
      {[0, 72, 144, 216, 288].map((deg) => (
        <ellipse
          key={deg}
          fill="#fffbec"
          cy="-22"
          rx="15"
          ry="23"
          transform={`rotate(${deg})`}
        />
      ))}
      <circle r="16" fill="#f8b745" />
    </g>
  );
}

function Pendant({ art }: { art: string }) {
  if (art === "star")
    return (
      <g transform="translate(389 926) scale(1.45)">
        <Star />
      </g>
    );
  if (art === "heart" || art === "jade")
    return (
      <path
        d="M389 893C331 828 283 926 389 972C492 927 451 825 389 893Z"
        fill={art === "jade" ? "#4dba9e" : "#f0756c"}
        stroke="#ffdf8b"
        strokeWidth="12"
      />
    );
  return (
    <g>
      <circle cx="389" cy="913" r="57" fill="#f1b140" />
      <circle cx="389" cy="903" r="51" fill="#ffda71" />
      <path
        d="M338 924Q394 901 440 924M389 918V957"
        stroke="#965724"
        strokeWidth="10"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="389" cy="950" r="12" fill="#965724" />
    </g>
  );
}
function Necklace({ art }: { art: string }) {
  const silk = art === "silk";
  return (
    <g transform="rotate(-8 391 856)">
      {art === "bow" || silk ? (
        <>
          <path
            fill={silk ? "#715491" : "#b74445"}
            d="M363 853L306 944L353 939L379 966L396 870L424 955L457 923L492 930L416 827Z"
          />
          <path
            fill={silk ? "#a980c5" : "#e5675a"}
            d="M389 846Q217 717 267 881Q287 955 389 846Q540 946 518 807Q500 744 389 846"
          />
          <path
            fill="none"
            stroke={silk ? "#d9bcef" : "#f69979"}
            strokeWidth="13"
            strokeLinecap="round"
            d="M300 814L368 847L312 867M472 813L419 844L469 858"
          />
          <rect
            fill={silk ? "#f4d0ee" : "#ffb57d"}
            x="360"
            y="819"
            width="65"
            height="62"
            rx="20"
          />
        </>
      ) : (
        <>
          <path
            fill="none"
            d="M253 793Q382 942 526 789"
            stroke="#fadb87"
            strokeWidth="13"
            strokeLinecap="round"
          />
          <circle
            fill="none"
            stroke="#d39131"
            strokeWidth="10"
            cx="389"
            cy="868"
            r="17"
          />
          <Pendant art={art} />
        </>
      )}
    </g>
  );
}
const shirts: Record<string, string> = {
  sun: "#f5b747",
  snow: "#ca4e47",
  mint: "#67b69d",
  marine: "#456b97",
  rose: "#e38c9d",
  winter: "#7cb4d8",
};
function Sweater({ art }: { art: string }) {
  const color = shirts[art];
  return (
    <>
      <path
        fill={color}
        d="M264 803L474 789Q537 802 535 871L520 982Q380 1065 174 1000Q145 882 264 787Z"
      />
      <path
        fill="none"
        stroke="#fff4dd"
        strokeWidth="16"
        d="M169 973Q333 1030 523 949M171 950Q333 1008 523 926"
      />
      <path
        fill="none"
        stroke="#552e21"
        opacity=".18"
        strokeWidth="7"
        d="M242 874Q222 924 235 1015M477 854Q495 906 472 1002"
      />
      <Scarf />
      <g transform="translate(252 909) scale(.8)">
        {art === "snow" || art === "winter" ? (
          <g stroke="#fff7eb" strokeWidth="9" strokeLinecap="round">
            {[0, 60, 120, 180, 240, 300].map((deg) => (
              <path
                key={deg}
                transform={`rotate(${deg})`}
                d="M0 0V42M-12 32L0 21L12 32"
                fill="none"
              />
            ))}
          </g>
        ) : art === "marine" ? (
          <Star />
        ) : (
          <Flower />
        )}
      </g>
    </>
  );
}
function Bowl({ art }: { art: string }) {
  const color =
    art === "moon" ? "#8983c9" : art === "flowers" ? "#93b576" : "#ee887b";
  return (
    <>
      <path
        fill={color}
        d="M599 1085Q719 959 919 1081L948 1173C934 1261 604 1291 574 1181Z"
      />
      <ellipse fill={color} cx="758" cy="1079" rx="163" ry="61" />
      <ellipse
        fill="#fff8ec"
        opacity=".28"
        cx="758"
        cy="1079"
        rx="163"
        ry="61"
      />
      <ellipse
        fill="#693b35"
        opacity=".45"
        cx="758"
        cy="1082"
        rx="143"
        ry="47"
      />
      <g transform="translate(757 1193)">
        {art === "moon" ? (
          <path fill="#ffe38d" d="M-5-42A44 44 0 1 0 42 8Q-12 16-5-42" />
        ) : art === "flowers" ? (
          <>
            <Flower />
            <g transform="translate(91 -13) scale(.65)">
              <Flower />
            </g>
            <g transform="translate(-94 -9) scale(.65)">
              <Flower />
            </g>
          </>
        ) : (
          <>
            <path fill="#cf4040" d="M0-29Q-70-40-26 22Q1 66 29 19Q64-39 0-29" />
            <path
              fill="#72934a"
              d="M-36-25L-8-27L-3-50L9-30L39-29L9-16L1-2L-10-18Z"
            />
            <path
              fill="none"
              stroke="#ffdb9a"
              strokeWidth="7"
              strokeLinecap="round"
              d="M-21-3V0M17-4V0M0 14V19"
            />
          </>
        )}
      </g>
    </>
  );
}

const roomFrames: Record<string, string> = {
  yarn: "96 1037 351 251",
  fish: "155 1061 381 225",
  garland: "518 212 418 282",
};
function Decoration({ art }: { art: string }) {
  if (art === "garland")
    return (
      <g>
        <path
          d="M548 266Q739 454 904 255"
          fill="none"
          stroke="#916039"
          strokeWidth="9"
          strokeLinecap="round"
        />
        {[
          [592, 323],
          [657, 370],
          [731, 382],
          [805, 360],
          [871, 311],
        ].map(([x, y], i) => (
          <g
            key={x}
            transform={`translate(${x} ${y}) rotate(${12 * i - 31}) scale(.72)`}
          >
            <path d="M0-22V-48" stroke="#ae744b" strokeWidth="7" />
            <Star />
          </g>
        ))}
      </g>
    );
  if (art === "yarn")
    return (
      <g>
        <ellipse
          cx="264"
          cy="1233"
          rx="112"
          ry="17"
          fill="#8f6633"
          opacity=".25"
        />
        <circle cx="256" cy="1150" r="92" fill="#d67072" />
        <g strokeWidth="9" strokeLinecap="round" fill="none">
          <path
            d="M173 1163Q215 1102 303 1083M179 1179Q224 1122 316 1098M190 1195Q238 1136 329 1115M201 1210Q249 1150 337 1132"
            stroke="#faac95"
          />
          <path
            d="M224 1216Q263 1157 339 1156M254 1226Q284 1180 335 1178M178 1123Q198 1074 254 1068"
            stroke="#ed9691"
          />
          <path
            d="M273 1234Q356 1269 345 1205Q341 1170 389 1202L414 1226"
            stroke="#c86572"
          />
        </g>
      </g>
    );
  if (art === "fish")
    return (
      <g transform="translate(355 1178) rotate(-8)">
        <ellipse cy="64" rx="151" ry="16" fill="#8f6633" opacity=".22" />
        <path
          fill="#55899b"
          d="M-59 32L-163 66Q-136 1-158-57L-59-28M-42-37Q12-116 36-49Z"
        />
        <path fill="#7fb6bd" d="M-109 0Q41-141 149 0Q36 143-109 0" />
        <path
          fill="none"
          d="M52-62Q13-6 55 66M-29-47Q-55 0-23 45"
          stroke="#f3f0d7"
          strokeWidth="14"
        />
        <circle cx="91" cy="-13" r="12" fill="#3c545c" />
        <circle cx="94" cy="-17" r="4" fill="white" />
      </g>
    );
  return <Bowl art={art} />;
}
function Layer({
  item,
  thumbnail = false,
}: {
  item: Item;
  thumbnail?: boolean;
}) {
  const { category, art } = item;
  // Additional transparent room-sized drawings can be supplied directly by the catalogue.
  if (art.startsWith("/cosmetics/"))
    return <image href={art} width="958" height="1282" />;
  switch (category) {
    case "coat":
      return (
        coats[art] && (thumbnail ? <Kitten art={art} /> : <Coat art={art} />)
      );
    case "hat":
      return <Hat art={art} />;
    case "neck":
      return <Necklace art={art} />;
    case "clothes":
      return <Sweater art={art} />;
    case "room":
      return <Decoration art={art} />;
  }
}
export function ProductArt({ item }: { item: Item }) {
  const area =
    item.category === "coat" && item.art.startsWith("/cosmetics/")
      ? "36 385 610 753"
      : (roomFrames[item.art] ?? frames[item.category]);
  return (
    <svg viewBox={area} aria-hidden="true">
      <Layer item={item} thumbnail />
    </svg>
  );
}
export function Outfit({ items }: { items: Item[] }) {
  if (!items.length) return null;
  return (
    <svg
      className="pet-outfit"
      viewBox="0 0 958 1282"
      role="img"
      aria-label={items.map((i) => i.name).join(", ")}
    >
      {(["coat", "clothes", "neck", "hat", "room"] as const).map((slot) => {
        const item = items.find((i) => i.category === slot);
        return (
          item && (
            <g key={slot} data-item={item.id}>
              <Layer item={item} />
            </g>
          )
        );
      })}
    </svg>
  );
}
