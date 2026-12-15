import { Fur, StandardBowl } from "./Fur";
import { Clothes } from "./Clothes";
import type { Category, Item } from "../../shared/game";

// All layers use the original room's coordinates. The store knows only an
// asset key and a slot. The renderer owns the geometry, palette and draw order.
const frames: Record<Category, string> = {
  coat: "56 425 580 700",
  hat: "56 280 601 507",
  neck: "175 703 423 322",
  clothes: "84 724 511 366",
  room: "530 967 464 330",
};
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
  if (art === "pompom")
    return (
      <g fill="#cc4636">
        <path d="M216 744C173 745 153 673 225 593L236 583C211 578 197 550 246 521C280 488 348 475 422 517C474 523 524 567 520 626C487 576 454 548 364 570C284 590 186 657 216 744Z" />
        <path d="M208 563Q187 562 191 541Q179 529 193 512Q187 485 205 481Q211 458 233 462Q246 442 260 454Q277 443 286 457Q303 454 304 472Q321 480 314 498L274 550L238 569Q218 574 208 563" />
        <path
          fill="#ca4334"
          d="M222 596Q245 557 314 531Q402 496 464 532Q510 553 519 616Q468 543 358 572Q270 598 217 681Q194 718 214 744C175 743 158 673 222 596Z"
        />
      </g>
    );
  if (art === "western")
    return (
      <g transform="translate(0 -25) rotate(-18 343 542)">
        <path
          fill="#825032"
          d="M83 484Q166 539 258 504L448 509Q562 550 614 483Q636 607 483 608L176 629Q60 608 83 484Z"
        />
        <path
          fill="#be7941"
          d="M197 556L237 400C250 355 295 402 335 405C400 408 438 349 456 413L497 555Z"
        />
        <path
          fill="#d79552"
          d="M224 477L242 408C257 375 296 422 337 419Q225 419 275 498Z"
        />
        <path fill="#774432" d="M203 528Q332 466 486 514L498 560L191 570Z" />
        <path
          fill="#da9e60"
          d="M82 483C201 639 387 419 615 482C591 525 575 575 533 600C364 516 223 593 141 620Q63 590 82 483Z"
        />
        <path
          fill="#ab673e"
          d="M141 620Q308 472 533 600Q360 518 201 635Q175 650 141 620Z"
        />
        <path
          fill="none"
          stroke="#f9c679"
          strokeWidth="9"
          strokeLinecap="round"
          d="M101 520C222 639 447 422 597 498"
        />
        <g transform="translate(321 505) scale(.8)">
          <Star />
        </g>
      </g>
    );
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
            d="M179 650C126 533 283 413 405 498Q483 515 514 589C460 497 243 502 179 650Z"
          />
          <circle fill={trim} cx="254" cy="501" r="78" />
          <path
            fill={main}
            d="M172 640Q187 482 402 499Q470 513 500 559Q363 432 172 640Z"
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
  if (art === "scarf")
    return (
      <>
        <path
          fill="#6d492e"
          opacity=".29"
          d="M248 820Q375 902 515 825L523 845Q411 915 252 848Z"
        />
        <path
          fill="#718951"
          d="M248 788Q326 806 429 781Q496 768 525 739Q540 747 532 769Q552 781 531 816Q501 861 437 871L431 936Q428 952 424 956Q428 996 412 999Q398 1002 395 982Q367 1013 368 973Q336 1008 341 967Q301 1005 331 920L354 864Q299 862 251 840Q238 838 248 788Z"
        />
        <path
          stroke="#a95430"
          strokeWidth="7"
          strokeLinecap="round"
          d="M279 795L258 824"
        />
      </>
    );
  const bow = art === "bow" || art === "silk";
  return (
    <g transform="translate(394 838) rotate(-8) scale(.76)">
      <path
        fill="none"
        stroke={bow ? (art === "silk" ? "#885ca7" : "#be5151") : "#ecc263"}
        strokeWidth={bow ? 24 : 14}
        strokeLinecap="round"
        d="M-160 -56Q-25 34 133 -62"
      />
      <g transform="translate(-389 -865)">
        <Jewellery art={art} />
      </g>
    </g>
  );
}
function Jewellery({ art }: { art: string }) {
  const silk = art === "silk";
  return (
    <g>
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
function Layer({ item }: { item: Item }) {
  const { category, art } = item;
  // Additional transparent room-sized drawings can be supplied directly by the catalogue.
  if (art.startsWith("/cosmetics/"))
    return <image href={art} width="958" height="1282" />;
  switch (category) {
    case "coat":
      return <Fur art={art} />;
    case "hat":
      return <Hat art={art} />;
    case "neck":
      return <Necklace art={art} />;
    case "clothes":
      return <Clothes art={art} flower={<Flower />} star={<Star />} />;
    case "room":
      return art === "standard" ? <StandardBowl /> : <Decoration art={art} />;
  }
}
export function ProductArt({ item }: { item: Item }) {
  const area = roomFrames[item.art] ?? frames[item.category];
  return (
    <svg viewBox={area} aria-hidden="true">
      <Layer item={item} />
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
