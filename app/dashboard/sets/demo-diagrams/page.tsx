import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, Sparkles } from "lucide-react";
import {
  QuestionSetViewer,
  type ViewerQuestionItem,
  type ViewerQuestionSetMeta,
} from "@/app/dashboard/sets/[id]/question-set-viewer";

export const metadata: Metadata = {
  title: "ভেক্টর ডায়াগ্রাম ডেমো | HSC প্রশ্ন বিল্ডার",
  description:
    "গ্যালভানিক কোষ, টাইট্রেশন, রাসায়নিক বিক্রিয়া, জৈব বিক্রিয়া ও ICT লজিক সার্কিট প্রিভিউ।",
};

const DEMO_META: ViewerQuestionSetMeta = {
  id: "demo-diagrams",
  title: "HSC ভেক্টর ডায়াগ্রাম ও সমীকরণ প্রিভিউ (ডেমো)",
  institute_name: "HSC প্রশ্ন বিল্ডার — স্যাম্পল কলেজ",
  paper_subject: "রসায়ন ১ম/২য় পত্র ও ICT অধ্যায় ৩",
  chapter_topic: "তড়িৎ রসায়ন • টাইট্রেশন • জৈব রসায়ন • লজিক গেট",
  duration_minutes: 60,
  total_marks: 50,
};

const DEMO_QUESTIONS: ViewerQuestionItem[] = [
  {
    id: "demo-1",
    position: 1,
    question_type: "CQ",
    difficulty_tier: "medium",
    style_tag: "standard",
    stimulus_text:
      "নিচের গ্যালভানিক কোষটি লক্ষ্য করো ($25^\\circ\\text{C}$ তাপমাত্রায় $E^\\circ_{\\text{Zn}^{2+}/\\text{Zn}} = -0.76\\text{ V}$ এবং $E^\\circ_{\\text{Cu}^{2+}/\\text{Cu}} = +0.34\\text{ V}$):",
    stimulus_meta: {
      diagram: {
        type: "galvanic_cell",
        title: "চিত্র-১: ড্যানিয়েল গ্যালভানিক কোষ",
        anode_metal: "Zn",
        anode_solution: "ZnSO₄",
        anode_molarity: "1.0 M",
        cathode_metal: "Cu",
        cathode_solution: "CuSO₄",
        cathode_molarity: "1.0 M",
        salt_bridge: "KCl",
        voltmeter_label: "1.10 V",
        electron_flow: "left_to_right",
      },
    },
    prompt_data: {
      sub_questions: [
        { label: "ক", marks: 1, text: "লবণ সেতু কী?" },
        { label: "খ", marks: 2, text: "গ্যালভানিক কোষে লবণ সেতু ব্যবহারের দুটি গুরুত্ব লেখো।" },
        { label: "গ", marks: 3, text: "উদ্দীপকের কোষটির প্রমাণ তড়িচ্চালক বল ($E^\\circ_{\\text{cell}}$) নির্ণয় করো।" },
        { label: "ঘ", marks: 4, text: "কোষটির অ্যানোড ও ক্যাথোড অর্ধকোষ বিক্রিয়া এবং সামগ্রিক কোষ বিক্রিয়া সমীকরণসহ ব্যাখ্যা করো।" },
      ],
    },
    answer_data: {
      answers: [
        { label: "ক", text: "দুটি অর্ধকোষের মধ্যে তড়িৎ নিরপেক্ষতা বজায় রাখতে ব্যবহৃত নিষ্ক্রিয় তড়িৎ বিশ্লেষ্যপূর্ণ U-আকৃতির নলকে লবণ সেতু বলে।" },
        { label: "খ", text: "লবণ সেতু উভয় অর্ধকোষে আয়নের ভারসাম্য রক্ষা করে এবং বর্তনী সম্পূর্ণ করে।" },
        { label: "গ", text: "$E^\\circ_{\\text{cell}} = E^\\circ_{\\text{cathode}} - E^\\circ_{\\text{anode}} = +0.34 - (-0.76) = +1.10\\text{ V}$।" },
        { label: "ঘ", text: "সামগ্রিক বিক্রিয়া: $\\ce{Zn(s) + Cu^{2+}(aq) -> Zn^{2+}(aq) + Cu(s)}$।" },
      ],
    },
    verification_status: "program_verified",
    verification_notes: "গ্যালভানিক কোষ SVG ও তড়িচ্চালক বল যাচাইকৃত।",
  },
  {
    id: "demo-2",
    position: 2,
    question_type: "CQ",
    difficulty_tier: "medium",
    style_tag: "standard",
    stimulus_text:
      "একটি অম্ল-ক্ষার টাইট্রেশন পরীক্ষায় নিচের সেটআপ ব্যবহার করে $\\ce{Na2CO3}$ দ্রবণের ঘনমাত্রা নির্ণয় করা হলো:",
    stimulus_meta: {
      diagram: {
        type: "titration_setup",
        title: "চিত্র-২: অম্ল-ক্ষার টাইট্রেশন সেটআপ",
        burette_solution: "HCl দ্রবণ",
        burette_molarity: "0.1 M",
        burette_volume: "20 mL",
        flask_solution: "Na₂CO₃ দ্রবণ",
        flask_molarity: "অজানা",
        flask_volume: "25 mL",
        indicator: "মিথাইল অরেঞ্জ",
      },
    },
    prompt_data: {
      sub_questions: [
        { label: "ক", marks: 1, text: "প্রাইমারি স্ট্যান্ডার্ড পদার্থ কাকে বলে?" },
        { label: "খ", marks: 2, text: "এই টাইট্রেশনে মিথাইল অরেঞ্জ উপযুক্ত নির্দেশক কেন?" },
        { label: "গ", marks: 3, text: "ফ্লাস্কে থাকা $\\ce{Na2CO3}$ দ্রবণের মোলার ঘনমাত্রা নির্ণয় করো।" },
        { label: "ঘ", marks: 4, text: "প্রশমন বিন্দুতে দ্রবণের $pH$ পরিসর বিশ্লেষণ করো।" },
      ],
    },
    answer_data: {
      answers: [
        { label: "ক", text: "যে পদার্থ প্রকৃতিতে বিশুদ্ধ অবস্থায় পাওয়া যায় এবং দীর্ঘদিন ঘনমাত্রা অপরিবর্তিত থাকে তাকে প্রাইমারি স্ট্যান্ডার্ড পদার্থ বলে।" },
        { label: "খ", text: "তীব্র অ্যাসিড ($\\ce{HCl}$) ও মৃদু ক্ষারের ($\\ce{Na2CO3}$) প্রশমন বিন্দু অম্লীয় ($pH \\approx 3.1-4.4$) হওয়ায় মিথাইল অরেঞ্জ উপযুক্ত।" },
        { label: "গ", text: "$\\ce{Na2CO3 + 2HCl -> 2NaCl + H2O + CO2}$ হতে $2 V_1 S_1 = V_2 S_2 \\Rightarrow S_1 = \\frac{20 \\times 0.1}{2 \\times 25} = 0.04\\text{ M}$।" },
        { label: "ঘ", text: "প্রশমন বিন্দুতে $\\ce{CO2}$ দ্রবীভূত থাকায় সামান্য অম্লীয় মাধ্যম সৃষ্টি হয়।" },
      ],
    },
    verification_status: "program_verified",
    verification_notes: "টাইট্রেশন সেটআপ SVG ও মোলারিটি হিসাব যাচাইকৃত।",
  },
  {
    id: "demo-3",
    position: 3,
    question_type: "CQ",
    difficulty_tier: "easy",
    style_tag: "standard",
    stimulus_text: "হেবার-বস পদ্ধতিতে অ্যামোনিয়া উৎপাদনের সাম্যাবস্থা বিক্রিয়াটি লক্ষ করো:",
    stimulus_meta: {
      diagram: {
        type: "chemical_reaction",
        title: "বিক্রিয়া: হেবার-বস পদ্ধতি",
        equations: [
          {
            ce: "N2(g) + 3H2(g) <=> 2NH3(g)",
            condition_above: "Fe প্রভাবক, 450°C",
            condition_below: "200 atm",
            delta_h: "\\Delta H = -92\\text{ kJ/mol}",
            note: "উভমুখী ও তাপোৎপাদী গ্যাসীয় বিক্রিয়া",
          },
        ],
      },
    },
    prompt_data: {
      sub_questions: [
        { label: "ক", marks: 1, text: "লা-শাতেলিয়ার নীতিটি বিবৃত করো।" },
        { label: "খ", marks: 2, text: "এই বিক্রিয়ায় চাপ বাড়ালে সাম্যাবস্থা কোন দিকে সরবে?" },
        { label: "গ", marks: 3, text: "বিক্রিয়াটির জন্য $K_p$ ও $K_c$-এর সম্পর্ক প্রতিপাদন করো।" },
        { label: "ঘ", marks: 4, text: "সর্বোচ্চ উৎপাদ পাওয়ার জন্য তাপমাত্রা ও চাপের অনুকূল শর্ত বিশ্লেষণ করো।" },
      ],
    },
    answer_data: {
      answers: [
        { label: "ক", text: "কোনো উভমুখী বিক্রিয়া সাম্যাবস্থায় থাকাকালে তাপমাত্রা, চাপ বা ঘনমাত্রা পরিবর্তন করলে সাম্যের অবস্থান এমনভাবে বদলায় যাতে পরিবর্তনের ফলাফল প্রশমিত হয়।" },
        { label: "খ", text: "বাম পাশে ৪ মোল ও ডান পাশে ২ মোল গ্যাস থাকায় চাপ বাড়ালে সাম্যাবস্থা ডান দিকে (উৎপাদের দিকে) সরে যাবে।" },
        { label: "গ", text: "$\\Delta n = 2 - 4 = -2$, সুতরাং $K_p = K_c (RT)^{-2}$।" },
        { label: "ঘ", text: "অত্যধিক নিম্ন তাপমাত্রায় বিক্রিয়ার গতি কমে যায়; তাই $450^\\circ\\text{C}$ ও $200\\text{ atm}$ হলো অনুকূল শর্ত।" },
      ],
    },
    verification_status: "program_verified",
    verification_notes: "KaTeX mhchem সমীকরণ যাচাইকৃত।",
  },
  {
    id: "demo-4",
    position: 4,
    question_type: "CQ",
    difficulty_tier: "hard_unconventional",
    style_tag: "unconventional",
    stimulus_text: "নিচের জৈব বিক্রিয়া দুটি পর্যবেক্ষণ করো:",
    stimulus_meta: {
      diagram: {
        type: "organic_reaction",
        title: "চিত্র-৩: বেনজিনের নাইট্রেশন ও ইথানলের জারণ",
        steps: [
          {
            reactants: [
              { smiles: "c1ccccc1", formula: "C6H6", label: "বেনজিন" },
            ],
            arrow_top: "গাঢ় HNO₃ + গাঢ় H₂SO₄",
            arrow_bottom: "55–60°C",
            arrow_type: "forward",
            products: [
              {
                smiles: "[O-][N+](=O)c1ccccc1",
                formula: "C6H5NO2",
                label: "নাইট্রোবেনজিন",
              },
            ],
            note: "ধাপ ১: ইলেকট্রোফিলিক অ্যারোমেটিক প্রতিস্থাপন",
          },
          {
            reactants: [{ smiles: "CCO", formula: "CH3CH2OH", label: "ইথানল" }],
            arrow_top: "K₂Cr₂O₇ + গাঢ় H₂SO₄",
            arrow_bottom: "তাপ (Δ)",
            arrow_type: "forward",
            products: [
              { smiles: "CC(=O)O", formula: "CH3COOH", label: "ইথানয়িক অ্যাসিড" },
            ],
            note: "ধাপ ২: প্রাইমারি অ্যালকোহলের পূর্ণ জারণ",
          },
        ],
      },
    },
    prompt_data: {
      sub_questions: [
        { label: "ক", marks: 1, text: "ইলেকট্রোফাইল কী?" },
        { label: "খ", marks: 2, text: "বেনজিনের নাইট্রেশনে গাঢ় $\\ce{H2SO4}$ এর ভূমিকা কী?" },
        { label: "গ", marks: 3, text: "ধাপ ১-এর ইলেকট্রোফিলিক প্রতিস্থাপন কৌশল ধাপে ধাপে দেখাও।" },
        { label: "ঘ", marks: 4, text: "ধাপ ২-এ উৎপন্ন যৌগটি কীভাবে শনাক্ত করবে তা সমীকরণসহ ব্যাখ্যা করো।" },
      ],
    },
    answer_data: {
      answers: [
        { label: "ক", text: "ইলেকট্রন-আকর্ষী বিকারককে ইলেকট্রোফাইল বলে।" },
        { label: "খ", text: "গাঢ় $\\ce{H2SO4}$ নাইট্রিক অ্যাসিড থেকে নাইট্রোনিয়াম আয়ন ($\\ce{NO2+}$) তৈরিতে সাহায্য করে।" },
        { label: "গ", text: "$\\ce{NO2+}$ বেনজিন বলয়ে যুক্ত হয়ে সিগমা কমপ্লেক্স গঠন করে এবং প্রোটন ত্যাগ করে নাইট্রোবেনজিন তৈরি করে।" },
        { label: "ঘ", text: "$\\ce{NaHCO3}$ দ্রবণের সাথে বিক্রিয়ায় $\\ce{CO2}$ বুদবুদ সৃষ্টি হলে কার্বক্সিলিক অ্যাসিড নিশ্চিত হয়।" },
      ],
    },
    verification_status: "program_verified",
    verification_notes: "OpenChemLib 2D SMILES কাঠামো যাচাইকৃত।",
  },
  {
    id: "demo-5",
    position: 5,
    question_type: "CQ",
    difficulty_tier: "medium",
    style_tag: "standard",
    stimulus_text: "নিচের লজিক সার্কিটটি লক্ষ্য করো এবং প্রশ্নগুলোর উত্তর দাও:",
    stimulus_meta: {
      diagram: {
        type: "logic_circuit",
        title: "চিত্র-৪: লজিক সার্কিট — Y = (A'B + AB')'",
        expression: "Y = (A'B + AB')' = A ⊙ B",
        inputs: ["A", "B"],
        gates: [
          { id: "notA", gate: "NOT", inputs: ["A"] },
          { id: "notB", gate: "NOT", inputs: ["B"] },
          { id: "and1", gate: "AND", inputs: ["notA", "B"] },
          { id: "and2", gate: "AND", inputs: ["A", "notB"] },
          { id: "nor1", gate: "NOR", inputs: ["and1", "and2"] },
        ],
        output_from: "nor1",
        output_label: "Y",
      },
    },
    prompt_data: {
      sub_questions: [
        { label: "ক", marks: 1, text: "সার্বজনীন গেট কাকে বলে?" },
        { label: "খ", marks: 2, text: "লজিক সার্কিটটির আউটপুট $Y$-এর বুলিয়ান সমীকরণ বের করো।" },
        { label: "গ", marks: 3, text: "সার্কিটটির সত্যক সারণি (Truth Table) তৈরি করো।" },
        { label: "ঘ", marks: 4, text: "দেখাও যে উদ্দীপকের সার্কিটটি একটি `XNOR` গেটের সমতুল্য।" },
      ],
    },
    answer_data: {
      answers: [
        { label: "ক", text: "যে গেট দিয়ে মৌলিক গেটসহ যেকোনো লজিক সার্কিট বাস্তবায়ন করা যায় তাকে সার্বজনীন গেট বলে (যেমন NAND, NOR)।" },
        { label: "খ", text: "$Y = \\overline{\\bar{A}B + A\\bar{B}} = A \\odot B$।" },
        { label: "গ", text: "নিচে সত্যক সারণি দেওয়া হলো।" },
        { label: "ঘ", text: "সত্যক সারণি অনুযায়ী $A = B$ হলে $Y = 1$ এবং $A \\neq B$ হলে $Y = 0$, যা `XNOR` গেটের সমতুল্য।" },
      ],
      diagram: {
        type: "truth_table",
        title: "সত্যক সারণি: Y = (A'B + AB')'",
        headers: ["A", "B", "A'B", "AB'", "Y"],
        rows: [
          ["0", "0", "0", "0", "1"],
          ["0", "1", "1", "0", "0"],
          ["1", "0", "0", "1", "0"],
          ["1", "1", "0", "0", "1"],
        ],
      },
    },
    verification_status: "program_verified",
    verification_notes: "লজিক গেট গ্রাফ ও সত্যক সারণি যাচাইকৃত।",
  },
];

export default function DemoDiagramsPage() {
  return (
    <main className="flex-1 bg-slate-50 px-4 py-8 sm:px-6 lg:px-8 print:bg-white print:p-0">
      <div className="mx-auto w-full max-w-4xl space-y-6 print:max-w-none print:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>ড্যাশবোর্ডে ফিরে যান</span>
          </Link>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>৫টি ভেক্টর ডায়াগ্রাম প্রিভিউ</span>
          </div>
        </div>

        <QuestionSetViewer
          questionSet={DEMO_META}
          initialQuestions={DEMO_QUESTIONS}
        />
      </div>
    </main>
  );
}
