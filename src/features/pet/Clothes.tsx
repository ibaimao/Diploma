import type { ReactNode } from "react";

// The neckline follows the chin. Nothing from the neck slot is part of a suit.
const neckline = "M266 800C323 814 438 801 492 763";
const shoulders = "C501 824 540 831 526 900";
const back = "C162 942 182 857 245 832Q263 827 266 800Z";
// The front paws meet at x=422. The narrower, farther sleeve ends higher
// than the near one. Only the cuffs separate them, not a seam on the chest.
const longHem =
  "Q511 950 487 1008Q456 1019 422 1019L423 1034Q380 1044 324 1042L313 1010";
const longCuffs =
  "M422 1003Q458 1002 494 990L489 1004Q456 1015 422 1015Z M318 1024Q372 1027 422 1016L423 1029Q372 1039 322 1037Z";
const shortHem =
  "Q518 935 498 982Q461 995 424 994L423 1005Q365 1016 314 1007L304 978";
const shortCuffs =
  "M424 976Q462 976 505 964L501 975Q462 987 424 986Z M307 988Q364 998 423 986L423 996Q365 1008 311 998Z";
const shirts: Record<string, string> = {
  sun: "#f5b747",
  snow: "#ca4e47",
  mint: "#67b69d",
  marine: "#456b97",
  rose: "#e38c9d",
  winter: "#7cb4d8",
};

function Snowflake() {
  return (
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
  );
}
function Overalls({ flower }: { flower: ReactNode }) {
  return (
    <>
      <path
        d={
          "M223 845Q293 844 313 917L333 925L313 836L491 818L497 900L526 885L526 900" +
          longHem +
          "L174 1004Q158 890 223 845Z"
        }
        fill="#6996bd"
      />
      <path
        d="M315 842L284 800L321 801L349 844ZM454 838L454 786L489 767L486 840Z"
        fill="#527ca5"
      />
      <path d="M343 875L456 866L450 913Q401 960 349 927Z" fill="#8fb5cc" />
      <path
        d="M350 884L448 876M182 982Q245 1002 307 991M327 1010Q378 1012 413 1004M430 989Q465 987 493 977"
        fill="none"
        stroke="#fff0bd"
        strokeWidth="5"
        strokeDasharray="9 7"
        strokeLinecap="round"
      />
      <path
        d="M173 999L313 1006L313 1028L175 1020Z M317 1021Q372 1024 423 1013L423 1034Q380 1044 324 1042Z M422 998Q456 998 495 987L487 1008Q456 1019 422 1019Z"
        fill="#a5cbdf"
      />
      <circle cx="333" cy="851" r="13" fill="#ffd981" />
      <circle cx="467" cy="839" r="13" fill="#ffd981" />
      <g transform="translate(245 918) scale(.7)">{flower}</g>
    </>
  );
}
function Vest({ star }: { star: ReactNode }) {
  return (
    <>
      <path
        fill="#97573a"
        d="M265 798L324 804L399 875L365 946L314 987L295 961L169 963C162 882 205 845 251 828Z M468 784L493 767C501 821 548 843 523 926L472 952L436 925Z"
      />
      <path
        fill="#d7934e"
        d="M264 798L323 800L395 877L302 842L319 824L275 829ZM470 779L492 767L505 809L479 811L502 823L448 877Z"
      />
      <path
        d="M175 938Q217 950 288 939L307 959L350 927M450 911L473 929L526 907"
        stroke="#f8d089"
        strokeWidth="7"
        strokeDasharray="12 9"
        fill="none"
      />
      <path
        d="M294 867Q256 905 287 957"
        stroke="#82422d"
        strokeWidth="10"
        strokeLinecap="round"
        fill="none"
      />
      <g transform="translate(334 891) rotate(-12) scale(.62)">{star}</g>
    </>
  );
}
function Pajamas({ star }: { star: ReactNode }) {
  return (
    <>
      <path
        fill="#af95cf"
        d={neckline + shoulders + longHem + "L175 1006" + back}
      />
      <path
        d="M268 800L335 808L405 848L325 855L301 833Z M490 767L448 788L405 848L473 827L480 812Z"
        fill="#f3d9ec"
      />
      <path
        d="M405 848Q416 936 393 1027M176 985L300 991"
        fill="none"
        stroke="#ffe0ef"
        strokeWidth="13"
      />
      <path d={longCuffs} fill="#ffe0ef" />
      {[870, 919, 968].map((y) => (
        <circle key={y} cx="386" cy={y} r="8" fill="#fff6d8" />
      ))}
      <path fill="#ffe59e" d="M246 870A43 43 0 1 0 285 930Q217 930 246 870" />
      {[
        [337, 898],
        [238, 966],
        [471, 870],
        [455, 941],
        [360, 968],
      ].map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(.36)`}>
          {star}
        </g>
      ))}
    </>
  );
}
function Cape({ star }: { star: ReactNode }) {
  return (
    <>
      <path
        fill="#5b599f"
        d="M264 796Q392 817 490 767Q498 849 549 921Q480 877 416 811Q326 981 145 993Q122 991 101 975Q160 946 189 893Q217 844 264 821Z"
      />
      <path
        fill="none"
        stroke="#fddc8d"
        strokeWidth="11"
        strokeLinecap="round"
        d="M126 972Q253 1003 405 811M447 814L524 889"
      />
      <path
        fill="#8a84cb"
        d="M265 795Q339 810 415 796L385 839Q299 843 248 825ZM416 795L492 762L505 806L443 826Z"
      />
      <path fill="#ffdf94" d="M270 863A39 39 0 1 0 307 909Q254 917 270 863" />
      {[
        [191, 935, 0.38],
        [334, 865, 0.27],
        [431, 811, 0.41],
        [293, 840, 0.19],
        [472, 833, 0.29],
      ].map(([x, y, scale]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${scale})`}>
          {star}
        </g>
      ))}
    </>
  );
}
export function Clothes({
  art,
  flower,
  star,
}: {
  art: string;
  flower: ReactNode;
  star: ReactNode;
}) {
  switch (art) {
    case "overalls":
      return <Overalls flower={flower} />;
    case "vest":
      return <Vest star={star} />;
    case "pajamas":
      return <Pajamas star={star} />;
    case "cape":
      return <Cape star={star} />;
  }
  const marine = art === "marine";
  const warm = art === "mint" || art === "snow";
  return (
    <>
      <path
        fill={shirts[art]}
        d={
          neckline +
          shoulders +
          (warm
            ? longHem + "Q242 1013 173 995"
            : shortHem + "Q241 980 171 963") +
          back
        }
      />
      {marine && (
        <path
          d="M189 897Q351 940 528 865 M173 939Q340 983 525 907"
          fill="none"
          stroke="#fcf5e9"
          strokeWidth="22"
        />
      )}
      <path
        d={
          warm
            ? "M171 974Q241 994 306 991M172 951Q338 1006 513 936"
            : "M172 947Q237 964 301 961"
        }
        fill="none"
        stroke="#fff4dd"
        strokeWidth={warm ? 13 : 10}
      />
      <path d={warm ? longCuffs : shortCuffs} fill="#fff4dd" />
      <path
        d="M310 889Q284 928 300 960"
        stroke="#552e21"
        opacity=".18"
        strokeWidth="8"
        fill="none"
      />
      <path
        d="M262 815Q359 849 496 782"
        fill="none"
        stroke="#fff2dc"
        strokeWidth="11"
      />
      <g transform="translate(248 900) scale(.8)">
        {art === "snow" || art === "winter" ? (
          <Snowflake />
        ) : marine ? (
          star
        ) : (
          flower
        )}
      </g>
    </>
  );
}
