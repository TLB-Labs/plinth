// Small clipboard fragments retaining Docs' outer formatting wrapper and Word's
// conditional list markers. The two selections have the same visible contents.
export const officePaste={
  'Google Docs':`<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-0d5f3970-b275-1319-2a85-506d3bbb0e53">
<p dir="ltr" style="line-height:1.38"><span style="font-weight:400">Plain </span><span style="font-weight:700">bold</span> <span style="font-style:italic">italic</span></p>
<ul style="margin-top:0;margin-bottom:0"><li dir="ltr"><p dir="ltr"><span style="font-weight:700;">One</span></p></li>
<li dir="ltr"><p dir="ltr"><span style="font-style:italic;">Two</span></p></li></ul></b>`,
  Word:`<!--StartFragment--><p class=MsoNormal>Plain <b>bold</b> <i>italic</i><o:p></o:p></p>
<p class=MsoListParagraphCxSpFirst style='mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span></span><![endif]><b>One</b><o:p></o:p></p>
<p class=MsoListParagraphCxSpLast style='mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span></span><![endif]><i>Two</i><o:p></o:p></p><!--EndFragment-->`
}
