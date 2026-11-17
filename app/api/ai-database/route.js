import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const DB_PATH = path.join(process.cwd(), 'data', 'saved_ai_questions.json');

// Helper to read local NoSQL database file
function readDatabase() {
  try {
    if (!fs.existsSync(DB_PATH)) {
      fs.writeFileSync(DB_PATH, JSON.stringify([]));
      return [];
    }
    const data = fs.readFileSync(DB_PATH, 'utf-8');
    return JSON.parse(data || '[]');
  } catch (err) {
    console.error('Error reading database file:', err);
    return [];
  }
}

// Helper to write to local NoSQL database file
function writeDatabase(items) {
  try {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(DB_PATH, JSON.stringify(items, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.error('Error writing database file:', err);
    return false;
  }
}

// Optional Supabase sync helper (if user provides Supabase environment variables)
async function syncToSupabaseIfConfigured(paper) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (supabaseUrl && supabaseKey) {
    try {
      await fetch(`${supabaseUrl}/rest/v1/ai_question_papers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': supabaseKey,
          'Authorization': `Bearer ${supabaseKey}`,
          'Prefer': 'return=minimal',
        },
        body: JSON.stringify({
          id: paper.id,
          title: paper.title,
          topic: paper.topic,
          tag: paper.tag,
          total_questions: paper.totalQuestions,
          created_at: paper.timestamp,
          questions: paper.questions,
        }),
      });
    } catch (err) {
      console.warn('Optional Supabase sync skipped:', err.message);
    }
  }
}

// GET: Retrieve all saved AI question papers
export async function GET() {
  try {
    const papers = readDatabase();
    return NextResponse.json({
      success: true,
      papers,
      storageType: process.env.NEXT_PUBLIC_SUPABASE_URL ? 'supabase+local' : 'local-nosql',
    });
  } catch (err) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// POST: Save a new AI question paper
export async function POST(req) {
  try {
    const body = await req.json();
    const { title, topic, tag = 'Computer', questions = [] } = body;

    if (!questions || !questions.length) {
      return NextResponse.json({ success: false, error: 'No questions provided to save.' }, { status: 400 });
    }

    const newPaper = {
      id: `ai_paper_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: title || `AI Exam: ${topic || 'Custom Topic'}`,
      topic: topic || 'General Topic',
      tag: tag || 'Computer',
      totalQuestions: questions.length,
      timestamp: new Date().toISOString(),
      questions,
    };

    const papers = readDatabase();
    papers.unshift(newPaper); // Newest first
    writeDatabase(papers);

    // Sync to Supabase in background if credentials exist
    syncToSupabaseIfConfigured(newPaper);

    return NextResponse.json({
      success: true,
      paper: newPaper,
      totalSaved: papers.length,
    });
  } catch (err) {
    console.error('Database save error:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// DELETE: Remove an AI paper by ID
export async function DELETE(req) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Missing paper ID.' }, { status: 400 });
    }

    const papers = readDatabase();
    const filtered = papers.filter((p) => p.id !== id);
    writeDatabase(filtered);

    return NextResponse.json({ success: true, remaining: filtered.length });
  } catch (err) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
