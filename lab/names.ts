/** A neutral list. A name follows from a number alone and never from anything about the person. */
const A = 'Ada Alba Aric Beno Bina Bryn Cato Ciri Cole Dara Dova Elio Elm Emre Edda Faye Fero Finn Galo Gita Goran Hale Hana Hedda Ines Iris Ivo Jory Joss Jun Kavi Kaya Kesi Leif Lore Luma Mads Mina Miro Nela Nils Noor Odo Oren Orla Paz Petra Pia Quill Rafe Remy Runa Sena Sol Suri Tavo Teo Tess Udo Ulla Una Vero Vian Wilo Wren Xan Yara Ysa Zeno Zora'.split(' ');
const B = 'Ash Barrow Brook Calder Crane Dell Fallow Fenn Garrow Hart Heath Hollis Kell Lark Linden Marsh Moss North Orchard Pike Quarry Reed Rook Sedge Stone Tarn Thorne Vale Ward Winter Wold Yarrow'.split(' ');
/** 70 and 32 share the factor 2, so the second name moves on by one each time the first list is through. */
export function nameOf(i: number, shift = 0): string {
  const n = i + shift * 7;
  return `${A[(n * 37 + shift) % A.length]} ${B[(n * 13 + Math.floor(n / A.length)) % B.length]}`;
}
