import React, { useState } from 'react';
import axios from 'axios';

export default function UploadResume() {
    const [file, setFile] = useState(null);
    const [link, setLink] = useState('');
    const [loading, setLoading] = useState(false);

    const handleUpload = async (e) => {
        e.preventDefault();
        if (!file) return;

        setLoading(true);
        const formData = new FormData();
        formData.append('resume', file);

        try {
            const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
            const res = await axios.post(`${API_URL}/api/upload`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            setLink(res.data.inviteLink);
        } catch (err) {
            console.error(err);
            alert('Upload failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center p-6">
            <div className="w-full max-w-lg animate-fadeIn">
                {/* Header */}
                <div className="text-center mb-8">
                    <div className="text-6xl mb-4">🎤</div>
                    <h1 className="text-4xl font-bold text-gradient mb-2">AI Interviewer</h1>
                    <p className="text-slate-400">Setup an AI-powered technical interview in seconds</p>
                </div>

                {/* Main Card */}
                <div className="glass-card p-8">
                    <h2 className="text-xl font-semibold mb-6 flex items-center gap-2">
                        <span className="text-2xl">📄</span>
                        Upload Candidate Resume
                    </h2>

                    <form onSubmit={handleUpload} className="space-y-6">
                        <div>
                            <label className="label">Resume File (PDF)</label>
                            <input
                                type="file"
                                accept=".pdf"
                                onChange={(e) => setFile(e.target.files[0])}
                                className="w-full"
                            />
                            {file && (
                                <p className="mt-2 text-sm text-emerald-400 flex items-center gap-1">
                                    ✓ {file.name}
                                </p>
                            )}
                        </div>

                        <button
                            type="submit"
                            disabled={loading || !file}
                            className="btn btn-primary w-full py-3 text-base"
                        >
                            {loading ? (
                                <>
                                    <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                    </svg>
                                    Processing Resume...
                                </>
                            ) : (
                                <>
                                    <span>🚀</span>
                                    Generate Interview Link
                                </>
                            )}
                        </button>
                    </form>
                </div>

                {/* Success Result */}
                {link && (
                    <div className="mt-6 glass-card p-6 animate-fadeIn border-l-4 border-emerald-500">
                        <div className="flex items-center gap-2 mb-4">
                            <span className="text-2xl">✅</span>
                            <h3 className="text-lg font-semibold text-emerald-400">Interview Ready!</h3>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <p className="label">Candidate Interview Link</p>
                                <div className="flex items-center gap-2">
                                    <code className="flex-1 text-xs">{window.location.origin}{link}</code>
                                    <button
                                        onClick={() => navigator.clipboard.writeText(window.location.origin + link)}
                                        className="btn btn-secondary text-xs px-3 py-1"
                                    >
                                        Copy
                                    </button>
                                </div>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-3 pt-2">
                                <a
                                    href={link}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="btn btn-secondary flex-1 justify-center"
                                >
                                    👤 Open Candidate View
                                </a>
                                <a
                                    href={`/monitor/${link.split('/').pop()}`}
                                    className="btn btn-primary flex-1 justify-center"
                                >
                                    🖥️ Open Monitor Dashboard
                                </a>
                            </div>

                            <p className="text-xs text-slate-500 text-center mt-4">
                                💡 Tip: Open Monitor Dashboard first, then share candidate link
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
