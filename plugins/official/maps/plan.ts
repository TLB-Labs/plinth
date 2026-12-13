// A garden campus with a walk from the west gate to the lakeside pavilion.
const tree=(x:number,y:number,r:number)=>'<g transform="translate('+x+' '+y+')"><circle cx="4" cy="6" r="'+r+
  '" fill="#446a5738"/><circle r="'+r+'" fill="#699875"/><circle cx="-3" cy="-4" r="'+(r-4)+'" fill="#89af7a"/></g>'
const grove=[[51,59,21],[88,91,17],[52,130,15],[99,179,25],[61,212,16],[113,261,20],[65,327,23],[121,332,16],
  [173,67,18],[219,42,14],[359,66,19],[417,49,14],[541,97,24],[594,49,16],[777,64,20],[832,99,15],[886,217,24],
  [901,265,15],[859,335,17],[903,370,22],[879,456,16],[906,519,19],[832,489,16],[716,476,15],[667,492,17],
  [356,565,24],[291,587,16],[232,536,19],[111,581,17],[52,552,23],[480,416,14],[518,418,14],[557,416,14]]
export const plan=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 640" width="960" height="640" aria-hidden="true">
<rect width="960" height="640" fill="#e5edda"/>
<path fill="#c6ddbc" d="M0 0h192l-38 88 34 158-50 132L0 408zM342 0h321l-38 117-101 69-83-50-76 11zM740 0h220v436l-71-29-78-136 41-109zM0 530l164-9 119 119H0z"/>
<path fill="#95cbd2" stroke="#fff" stroke-width="7" d="M418 640q-59-71 18-126t159-7q89 51 176 18t189 37v78z"/>
<path stroke="#c6e5e4" fill="none" stroke-width="5" stroke-linecap="round" d="M459 575h75m40 30h88m-24-39h47m133 16h62m-32 27h61"/>
<g fill="none" stroke="#fffdf4" stroke-linejoin="round">
<path stroke-width="40" d="M0 480h144l144-256 192 109 211-154 96 269 173 33M480 333V0M144 480l317-12 19-135 317 12M691 179 492 111"/>
<path stroke-width="19" d="M288 224H185V119h176v80M480 333l-142 74-194 73M787 448l-39 192M806 242l82-91V0"/>
</g>
<g fill="#c7cea8" stroke="#fffdf4" stroke-width="8"><rect x="262" y="333" width="94" height="33" rx="6"/><rect x="262" y="371" width="94" height="33" rx="6"/><rect x="262" y="409" width="94" height="33" rx="6"/></g>
<g fill="#42645728" transform="translate(7 10)"><path d="M50 400h92v56H50zM205 82h178v96h-74v27H205zM625 76h134v77H625zM617 365h119v64H617z"/></g>
<g fill="#eed3ac" stroke="#b1805d" stroke-width="4" stroke-linejoin="round">
<path d="M50 400h92v56H50zM205 82h178v96h-74v27H205zM617 365h119v64H617z"/>
<path fill="#d29a74" d="m205 82 48 48v75h-48zM383 82l-48 48v48h48zM617 365l34 32h53l32-32z"/>
<path fill="none" d="M253 130h82M50 400l25 28h42l25-28m-92 56 25-28m42 0 25 28m475-27 34-32m53 0 32 32"/>
</g>
<g fill="#bad9d7" stroke="#548782" stroke-width="4">
<path d="M625 76h134v77H625z"/>
<path d="M625 114h134M648 76v77m22 0V76m22 0v77m22 0V76m22 0v77"/>
</g>
<circle cx="480" cy="333" r="65" fill="#eee3d2" stroke="#fffdf4" stroke-width="14"/>
<circle cx="480" cy="333" r="43" fill="none" stroke="#c7b6a3" stroke-width="4"/>
<path d="M476 285h8v96h-8zM432 329h96v8h-96z" fill="#fffdf4"/>
<path fill="#e4c799" stroke="#a48760" stroke-width="4" d="M728 511h57v129h-57z"/>
<path stroke="#a48760" stroke-width="3" d="M728 530h57m-57 20h57m-57 20h57m-57 20h57m-57 20h57m-57 20h57"/>
${grove.map(([x,y,r])=>tree(x,y,r)).join('')}
<g transform="translate(897 63)" fill="#29483d"><circle r="38" fill="#fffdf4"/><path d="M0-17 13 18 0 11-13 18z"/><path d="M0-17v28l13 7z" fill="#93b1a0"/><path d="M-5-20v-10l10 10v-10" fill="none" stroke="#29483d" stroke-width="2"/></g>
</svg>`
