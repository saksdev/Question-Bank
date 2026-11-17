import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const DEFAULT_PATH = path.join(process.cwd(), 'data', 'questions.json');
const AI_BANK_PATH = path.join(process.cwd(), 'data', 'ai_generated_questions.json');

// In-Memory Fast Cache for Sub-millisecond Responses (<1ms)
let questionsMemoryCache = null;
let cacheTimestamp = 0;
const CACHE_TTL = 30000; // 30 seconds

function invalidateCache() {
  questionsMemoryCache = null;
  cacheTimestamp = 0;
}

function readJsonFile(filePath, defaultValue = []) {
  try {
    if (!fs.existsSync(filePath)) return defaultValue;
    const content = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(content || '[]');
  } catch (err) {
    console.error(`Error reading ${filePath}:`, err);
    return defaultValue;
  }
}

function writeJsonFile(filePath, data) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    invalidateCache();
    return true;
  } catch (err) {
    console.error(`Error writing ${filePath}:`, err);
    return false;
  }
}

// Optional Supabase sync for AI questions
async function syncQuestionsToSupabase(questions) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (supabaseUrl && supabaseKey && questions.length) {
    try {
      const records = questions.map((q) => ({
        id: q.id,
        tag: q.tag,
        question: q.question,
        question_hi: q.question_hi,
        options: q.options,
        options_hi: q.options_hi,
        correct_answer: q.correct_answer,
        explanation: q.explanation,
        source: 'ai',
        created_at: new Date().toISOString(),
      }));

      await fetch(`${supabaseUrl}/rest/v1/ai_questions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify(records),
      });
    } catch (e) {
      console.warn('Supabase questions sync skipped:', e.message);
    }
  }
}

// GET: Returns all questions (both official default and AI-generated tag-based questions)
export async function GET() {
  try {
    if (questionsMemoryCache && Date.now() - cacheTimestamp < CACHE_TTL) {
      return NextResponse.json(questionsMemoryCache, {
        headers: {
          'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=30',
          'X-Cache': 'HIT',
        },
      });
    }

    const defaultData = readJsonFile(DEFAULT_PATH, { questions: [] });
    const defaultList = (defaultData.questions || defaultData || []).map((q, idx) => ({
      ...q,
      id: q.id || `DEF_${idx + 1}`,
      source: 'default',
    }));

    const aiList = readJsonFile(AI_BANK_PATH, []).map((q, idx) => ({
      ...q,
      id: q.id || `AI_SAVED_${idx + 1}`,
      source: 'ai',
    }));

    const combined = [...defaultList, ...aiList];

    // Calculate sectional breakdown for both
    const statsByTag = {};
    combined.forEach((q) => {
      const tag = q.tag || 'Other';
      if (!statsByTag[tag]) {
        statsByTag[tag] = { total: 0, default: 0, ai: 0 };
      }
      statsByTag[tag].total++;
      if (q.source === 'ai') statsByTag[tag].ai++;
      else statsByTag[tag].default++;
    });

    const payload = {
      success: true,
      questions: combined,
      stats: {
        total: combined.length,
        defaultCount: defaultList.length,
        aiCount: aiList.length,
        byTag: statsByTag,
      },
    };

    questionsMemoryCache = payload;
    cacheTimestamp = Date.now();

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=30',
        'X-Cache': 'MISS',
      },
    });
  } catch (err) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// POST: Save AI generated questions into tag-based AI question bank
export async function POST(req) {
  try {
    const body = await req.json();
    const newQuestions = body.questions || [];

    if (!Array.isArray(newQuestions) || !newQuestions.length) {
      return NextResponse.json({ success: false, error: 'No questions provided.' }, { status: 400 });
    }

    const existingAi = readJsonFile(AI_BANK_PATH, []);
    const existingStems = new Set(existingAi.map((q) => (q.question || '').trim().toLowerCase()));

    const toAdd = [];
    for (const q of newQuestions) {
      const stem = (q.question || '').trim().toLowerCase();
      if (stem && !existingStems.has(stem)) {
        existingStems.add(stem);
        toAdd.push({
          ...q,
          id: q.id || `AI_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          source: 'ai',
          created_at: new Date().toISOString(),
        });
      }
    }

    if (toAdd.length > 0) {
      const updated = [...existingAi, ...toAdd];
      writeJsonFile(AI_BANK_PATH, updated);
      syncQuestionsToSupabase(toAdd);
    }

    return NextResponse.json({
      success: true,
      added: toAdd.length,
      totalAi: existingAi.length + toAdd.length,
    });
  } catch (err) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// PUT: Update an existing question (Stem, options, answer key, tag, or explanation)
export async function PUT(req) {
  try {
    const updatedQ = await req.json();
    if (!updatedQ || !updatedQ.id) {
      return NextResponse.json({ success: false, error: 'Question ID is required for update.' }, { status: 400 });
    }

    // 1. Check AI Bank first
    const aiList = readJsonFile(AI_BANK_PATH, []);
    const aiIdx = aiList.findIndex((q) => q.id === updatedQ.id);

    if (aiIdx !== -1) {
      aiList[aiIdx] = { ...aiList[aiIdx], ...updatedQ, updatedAt: new Date().toISOString() };
      writeJsonFile(AI_BANK_PATH, aiList);
      return NextResponse.json({ success: true, location: 'ai_bank', question: aiList[aiIdx] });
    }

    // 2. Check Default Bank
    const defaultData = readJsonFile(DEFAULT_PATH, { questions: [] });
    const defQuestions = defaultData.questions || defaultData || [];
    const defIdx = defQuestions.findIndex((q, i) => (q.id || `DEF_${i + 1}`) === updatedQ.id);

    if (defIdx !== -1) {
      defQuestions[defIdx] = { ...defQuestions[defIdx], ...updatedQ, id: updatedQ.id };
      defaultData.questions = defQuestions;
      writeJsonFile(DEFAULT_PATH, defaultData);
      return NextResponse.json({ success: true, location: 'default_bank', question: defQuestions[defIdx] });
    }

    return NextResponse.json({ success: false, error: 'Question with given ID not found.' }, { status: 404 });
  } catch (err) {
    console.error('Error updating question:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// DELETE: Delete a question by ID
export async function DELETE(req) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const action = searchParams.get('action');

    // Special Action: Deduplication Scanner & Auto-clean
    if (action === 'deduplicate') {
      const defaultData = readJsonFile(DEFAULT_PATH, { questions: [] });
      const defQuestions = defaultData.questions || defaultData || [];
      const aiList = readJsonFile(AI_BANK_PATH, []);

      const seenStems = new Set();
      let duplicatesRemoved = 0;

      // Keep default bank unique
      const cleanDefault = [];
      for (const q of defQuestions) {
        const norm = (q.question || q.question_hi || '').trim().toLowerCase();
        if (!norm || seenStems.has(norm)) {
          duplicatesRemoved++;
        } else {
          seenStems.add(norm);
          cleanDefault.push(q);
        }
      }

      // Keep AI bank unique and non-overlapping with default
      const cleanAi = [];
      for (const q of aiList) {
        const norm = (q.question || q.question_hi || '').trim().toLowerCase();
        if (!norm || seenStems.has(norm)) {
          duplicatesRemoved++;
        } else {
          seenStems.add(norm);
          cleanAi.push(q);
        }
      }

      defaultData.questions = cleanDefault;
      writeJsonFile(DEFAULT_PATH, defaultData);
      writeJsonFile(AI_BANK_PATH, cleanAi);

      return NextResponse.json({
        success: true,
        duplicatesRemoved,
        remainingDefault: cleanDefault.length,
        remainingAi: cleanAi.length,
        totalRemaining: cleanDefault.length + cleanAi.length,
      });
    }

    if (!id) {
      return NextResponse.json({ success: false, error: 'Missing question ID.' }, { status: 400 });
    }

    // 1. Try removing from AI Bank
    const aiList = readJsonFile(AI_BANK_PATH, []);
    const filteredAi = aiList.filter((q) => q.id !== id);
    if (filteredAi.length !== aiList.length) {
      writeJsonFile(AI_BANK_PATH, filteredAi);
      return NextResponse.json({ success: true, location: 'ai_bank', remaining: filteredAi.length });
    }

    // 2. Try removing from Default Bank
    const defaultData = readJsonFile(DEFAULT_PATH, { questions: [] });
    const defQuestions = defaultData.questions || defaultData || [];
    const filteredDef = defQuestions.filter((q, i) => (q.id || `DEF_${i + 1}`) !== id);

    if (filteredDef.length !== defQuestions.length) {
      defaultData.questions = filteredDef;
      writeJsonFile(DEFAULT_PATH, defaultData);
      return NextResponse.json({ success: true, location: 'default_bank', remaining: filteredDef.length });
    }

    return NextResponse.json({ success: false, error: 'Question not found.' }, { status: 404 });
  } catch (err) {
    console.error('Error deleting question:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
