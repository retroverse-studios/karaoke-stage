
import React, { useState, useEffect } from 'react';
import { UserSettings, CategoryDisplayMode, CustomCategory, ParticleType } from '../types';
import { THEMES } from '../constants';
import { isStoragePersistent, requestPersistentStorage } from '../utils/storageHealth';
import { showConfirm } from '../utils/dialogs';
import Modal from './Modal';

interface SettingsModalProps {
  settings: UserSettings;
  onUpdateSettings: (settings: UserSettings) => void;
  onClose: () => void;
}

const EMOJI_OPTIONS = ['🎵', '🎶', '🎤', '🎸', '🎹', '🎺', '🥁', '🎻', '💿', '📀', '🎧', '🔊', '⭐', '💫', '✨', '🌟', '❤️', '💕', '💖', '🔥', '🌈', '🎀', '🎁', '🎊', '🎉', '👨', '👩', '👴', '👵', '👶', '🧒', '👦', '👧', '🍺', '🍷', '🥂', '🍾', '☀️', '🌙', '⚡', '💎'];

const PARTICLE_OPTIONS: { type: ParticleType; label: string; preview: string }[] = [
  { type: 'star', label: 'Stars', preview: '⭐✨' },
  { type: 'snow', label: 'Snow', preview: '❄️' },
  { type: 'confetti', label: 'Confetti', preview: '🎊🎉' },
  { type: 'heart', label: 'Hearts', preview: '💕💖' },
  { type: 'sparkle', label: 'Sparkles', preview: '✨💫' },
  { type: 'bubble', label: 'Bubbles', preview: '🫧' },
  { type: 'bat', label: 'Spooky', preview: '🦇🎃' },
  { type: 'egg', label: 'Spring', preview: '🥚🌸' },
];

const COLOR_OPTIONS = [
  { hex: '#dc2626', name: 'Red' },
  { hex: '#ea580c', name: 'Orange' },
  { hex: '#d97706', name: 'Amber' },
  { hex: '#ca8a04', name: 'Yellow' },
  { hex: '#65a30d', name: 'Lime' },
  { hex: '#16a34a', name: 'Green' },
  { hex: '#0d9488', name: 'Teal' },
  { hex: '#0891b2', name: 'Cyan' },
  { hex: '#0284c7', name: 'Sky' },
  { hex: '#2563eb', name: 'Blue' },
  { hex: '#4f46e5', name: 'Indigo' },
  { hex: '#7c3aed', name: 'Violet' },
  { hex: '#9333ea', name: 'Purple' },
  { hex: '#c026d3', name: 'Fuchsia' },
  { hex: '#db2777', name: 'Pink' },
  { hex: '#e11d48', name: 'Rose' },
];

const BLANK_CATEGORY: CustomCategory = {
  id: '',
  name: '',
  emoji: '🎵',
  primaryHex: '#2563eb',
  particleType: 'star'
};

const SettingsModal: React.FC<SettingsModalProps> = ({ settings, onUpdateSettings, onClose }) => {
  const [activeTab, setActiveTab] = useState<'general' | 'categories' | 'custom'>('general');
  // The form's category: a new one while its id is empty, else the one being edited
  const [newCategory, setNewCategory] = useState<CustomCategory>(BLANK_CATEGORY);
  const isEditing = newCategory.id !== '';
  const [storagePersistent, setStoragePersistent] = useState<boolean | null>(null);

  useEffect(() => {
    isStoragePersistent().then(setStoragePersistent);
  }, []);

  const handleDarkModeToggle = () => {
    onUpdateSettings({ ...settings, darkMode: !settings.darkMode });
  };

  const handleDisplayModeChange = (mode: CategoryDisplayMode) => {
    onUpdateSettings({ ...settings, categoryDisplay: mode });
  };

  const handleCategoryVisibilityToggle = (categoryId: string) => {
    const hidden = settings.hiddenCategories || [];
    if (hidden.includes(categoryId)) {
      onUpdateSettings({ ...settings, hiddenCategories: hidden.filter(id => id !== categoryId) });
    } else {
      onUpdateSettings({ ...settings, hiddenCategories: [...hidden, categoryId] });
    }
  };

  const handleSaveCategory = () => {
    const name = newCategory.name.trim();
    if (!name) return;

    const existing = settings.customCategories || [];
    onUpdateSettings({
      ...settings,
      customCategories: isEditing
        ? existing.map(c => c.id === newCategory.id ? { ...newCategory, name } : c)
        : [...existing, { ...newCategory, id: `custom-${Date.now()}`, name }]
    });
    setNewCategory(BLANK_CATEGORY);
  };

  const handleDeleteCustomCategory = async (id: string) => {
    if (!await showConfirm('Delete this custom category? Its songs stay in your library, under All Songs.', 'Delete')) return;

    const customCategories = settings.customCategories || [];
    onUpdateSettings({
      ...settings,
      customCategories: customCategories.filter(c => c.id !== id)
    });
    if (newCategory.id === id) setNewCategory(BLANK_CATEGORY);
  };

  const builtInThemes = Object.values(THEMES).filter(t => t.id !== 'classic');
  const customCategories = settings.customCategories || [];

  const visibilityRow = ({ id, name, emoji }: { id: string; name: string; emoji: string }) => {
    const isHidden = (settings.hiddenCategories || []).includes(id);
    return (
      <button
        key={id}
        onClick={() => handleCategoryVisibilityToggle(id)}
        className={`w-full flex items-center gap-3 p-3 rounded-xl transition-all ${
          settings.darkMode ? 'bg-white/5 hover:bg-white/10' : 'bg-gray-50 hover:bg-gray-100'
        }`}
      >
        <div className={`w-6 h-6 rounded border-2 flex items-center justify-center transition-all ${
          !isHidden ? 'bg-purple-600 border-purple-600' : settings.darkMode ? 'border-gray-600' : 'border-gray-300'
        }`}>
          {!isHidden && (
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" />
            </svg>
          )}
        </div>
        <span className="text-xl">{emoji}</span>
        <span className={`flex-1 text-left font-medium ${settings.darkMode ? 'text-white' : 'text-gray-900'}`}>
          {name}
        </span>
        <span className={`text-xs ${isHidden ? 'text-red-400' : 'text-green-400'}`}>
          {isHidden ? 'Hidden' : 'Visible'}
        </span>
      </button>
    );
  };

  return (
    <Modal
      label="Settings"
      onClose={onClose}
      className="rounded-[2rem] p-6 max-w-2xl overflow-hidden flex flex-col"
      isDark={settings.darkMode}
    >
      <h2 className={`text-2xl font-bold mb-6 ${settings.darkMode ? 'text-white' : 'text-gray-900'}`}>
        Settings
      </h2>

      {/* Tabs */}
      <div className="flex gap-2 mb-6">
        {(['general', 'categories', 'custom'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            aria-pressed={activeTab === tab}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              activeTab === tab
                ? 'bg-purple-600 text-white'
                : settings.darkMode 
                  ? 'bg-white/10 text-gray-400 hover:bg-white/20' 
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {tab === 'general' && 'General'}
            {tab === 'categories' && 'Show/Hide'}
            {tab === 'custom' && 'Custom Categories'}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {/* General Tab */}
        {activeTab === 'general' && (
          <div className="space-y-6">
            {/* Dark Mode Toggle */}
            <div className={`p-4 rounded-xl ${settings.darkMode ? 'bg-white/5' : 'bg-gray-50'}`}>
              <div className="flex items-center justify-between">
                <div>
                  <h3 className={`font-semibold ${settings.darkMode ? 'text-white' : 'text-gray-900'}`}>
                    Dark Mode
                  </h3>
                  <p className={`text-sm ${settings.darkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                    Toggle between dark and light theme
                  </p>
                </div>
                <button
                  onClick={handleDarkModeToggle}
                  role="switch"
                  aria-checked={settings.darkMode}
                  aria-label="Dark mode"
                  className={`w-14 h-8 rounded-full transition-all relative ${
                    settings.darkMode ? 'bg-purple-600' : 'bg-gray-300'
                  }`}
                >
                  <div className={`absolute top-1 w-6 h-6 rounded-full bg-white shadow transition-all ${
                    settings.darkMode ? 'left-7' : 'left-1'
                  }`}>
                    <span className="flex items-center justify-center h-full text-sm">
                      {settings.darkMode ? '🌙' : '☀️'}
                    </span>
                  </div>
                </button>
              </div>
            </div>


            {/* Backing Track Volume */}
            <div className={`p-4 rounded-xl ${settings.darkMode ? 'bg-white/5' : 'bg-gray-50'}`}>
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className={`font-semibold ${settings.darkMode ? 'text-white' : 'text-gray-900'}`}>
                    Backing Track Volume
                  </h3>
                  <p className={`text-sm ${settings.darkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                    Playback volume for the song audio
                  </p>
                </div>
                <span className={`text-sm font-bold ${settings.darkMode ? 'text-white' : 'text-gray-900'}`}>
                  {settings.backingVolume}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={settings.backingVolume}
                onChange={(e) => onUpdateSettings({ ...settings, backingVolume: Number(e.target.value) })}
                aria-label="Backing track volume"
                className="w-full accent-purple-600"
              />
            </div>

            {/* Library storage protection */}
            <div className={`p-4 rounded-xl ${settings.darkMode ? 'bg-white/5' : 'bg-gray-50'}`}>
              <h3 className={`font-semibold ${settings.darkMode ? 'text-white' : 'text-gray-900'}`}>
                Library Storage
              </h3>
              {storagePersistent ? (
                <p className="text-sm text-green-500">Protected: the browser will keep your songs.</p>
              ) : (
                <>
                  <p className={`text-sm mb-3 ${settings.darkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                    Not protected: the browser may clear your songs if the disk runs low
                    (Safari also clears sites unused for about a week). Keep your original
                    song folder so you can re-import.
                  </p>
                  <button
                    type="button"
                    onClick={async () => setStoragePersistent(await requestPersistentStorage(true))}
                    className="px-4 py-2 rounded-lg text-sm font-bold bg-purple-600 hover:bg-purple-500 text-white"
                  >
                    Ask the browser to keep my songs
                  </button>
                </>
              )}
            </div>

            {/* Category Display Mode */}
            <div className={`p-4 rounded-xl ${settings.darkMode ? 'bg-white/5' : 'bg-gray-50'}`}>
              <h3 className={`font-semibold mb-3 ${settings.darkMode ? 'text-white' : 'text-gray-900'}`}>
                Category Display
              </h3>
              <div className="flex gap-2">
                {(['emoji', 'both', 'name'] as const).map(mode => (
                  <button
                    key={mode}
                    onClick={() => handleDisplayModeChange(mode)}
                    aria-pressed={settings.categoryDisplay === mode}
                    className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all ${
                      settings.categoryDisplay === mode
                        ? 'bg-purple-600 text-white'
                        : settings.darkMode
                          ? 'bg-white/10 text-gray-400 hover:bg-white/20'
                          : 'bg-gray-200 text-gray-600 hover:bg-gray-300'
                    }`}
                  >
                    {mode === 'emoji' && '😀 Emoji'}
                    {mode === 'both' && '😀 Both'}
                    {mode === 'name' && 'Aa Name'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Categories Tab */}
        {activeTab === 'categories' && (
          <div className="space-y-3">
            <p className={`text-sm mb-4 ${settings.darkMode ? 'text-gray-400' : 'text-gray-500'}`}>
              Choose which categories appear in the navigation bar. "All Songs" is always visible.
            </p>
            
            {/* Built-in categories */}
            <div className={`text-xs uppercase tracking-wider mb-2 ${settings.darkMode ? 'text-gray-500' : 'text-gray-400'}`}>
              Built-in Categories
            </div>
            {builtInThemes.map(visibilityRow)}

            {/* Custom categories */}
            {customCategories.length > 0 && (
              <>
                <div className={`text-xs uppercase tracking-wider mt-6 mb-2 ${settings.darkMode ? 'text-gray-500' : 'text-gray-400'}`}>
                  Custom Categories
                </div>
                {customCategories.map(visibilityRow)}
              </>
            )}
          </div>
        )}

        {/* Custom Categories Tab */}
        {activeTab === 'custom' && (
          <div className="space-y-6">
            {/* Create New Category */}
            <div className={`p-4 rounded-xl ${settings.darkMode ? 'bg-white/5' : 'bg-gray-50'}`}>
              <h3 className={`font-semibold mb-4 ${settings.darkMode ? 'text-white' : 'text-gray-900'}`}>
                {isEditing ? 'Edit Category' : 'Create New Category'}
              </h3>
              
              <div className="space-y-4">
                {/* Name */}
                <div>
                  <label htmlFor="category-name" className={`text-xs uppercase tracking-wider ${settings.darkMode ? 'text-gray-500' : 'text-gray-400'}`}>
                    Name
                  </label>
                  <input
                    id="category-name"
                    type="text"
                    value={newCategory.name}
                    onChange={(e) => setNewCategory({ ...newCategory, name: e.target.value })}
                    placeholder="e.g., Dad's Favorites, Wedding, 21st Party"
                    className={`w-full mt-1 px-4 py-2 rounded-lg outline-none ${
                      settings.darkMode 
                        ? 'bg-black/40 border border-white/10 text-white' 
                        : 'bg-white border border-gray-200 text-gray-900'
                    }`}
                  />
                </div>

                {/* Emoji */}
                <div>
                  <p className={`text-xs uppercase tracking-wider ${settings.darkMode ? 'text-gray-500' : 'text-gray-400'}`}>
                    Icon
                  </p>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {EMOJI_OPTIONS.map(emoji => (
                      <button
                        key={emoji}
                        onClick={() => setNewCategory({ ...newCategory, emoji })}
                        aria-pressed={newCategory.emoji === emoji}
                        className={`w-9 h-9 rounded-lg text-lg transition-all ${
                          newCategory.emoji === emoji
                            ? 'bg-purple-600 ring-2 ring-purple-400'
                            : settings.darkMode ? 'bg-white/10 hover:bg-white/20' : 'bg-gray-100 hover:bg-gray-200'
                        }`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color */}
                <div>
                  <p className={`text-xs uppercase tracking-wider ${settings.darkMode ? 'text-gray-500' : 'text-gray-400'}`}>
                    Color
                  </p>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {COLOR_OPTIONS.map(({ hex, name }) => (
                      <button
                        key={hex}
                        onClick={() => setNewCategory({ ...newCategory, primaryHex: hex })}
                        aria-label={name}
                        title={name}
                        aria-pressed={newCategory.primaryHex === hex}
                        className={`w-8 h-8 rounded-lg transition-all ${
                          newCategory.primaryHex === hex ? 'ring-2 ring-white scale-110' : ''
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>

                {/* Particle Type */}
                <div>
                  <p className={`text-xs uppercase tracking-wider ${settings.darkMode ? 'text-gray-500' : 'text-gray-400'}`}>
                    Falling Particles
                  </p>
                  <div className="grid grid-cols-4 gap-2 mt-1">
                    {PARTICLE_OPTIONS.map(opt => (
                      <button
                        key={opt.type}
                        onClick={() => setNewCategory({ ...newCategory, particleType: opt.type })}
                        aria-pressed={newCategory.particleType === opt.type}
                        className={`p-2 rounded-lg text-center transition-all ${
                          newCategory.particleType === opt.type
                            ? 'bg-purple-600 text-white'
                            : settings.darkMode ? 'bg-white/10 hover:bg-white/20' : 'bg-gray-100 hover:bg-gray-200'
                        }`}
                      >
                        <div className="text-lg">{opt.preview}</div>
                        <div className="text-xs mt-1">{opt.label}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Preview & Create */}
                <div className="flex items-center gap-4 pt-2">
                  <div 
                    className="flex items-center gap-2 px-4 py-2 rounded-xl"
                    style={{ backgroundColor: `${newCategory.primaryHex}40` }}
                  >
                    <span className="text-xl">{newCategory.emoji}</span>
                    <span className={`font-medium ${settings.darkMode ? 'text-white' : 'text-gray-900'}`}>
                      {newCategory.name || 'Preview'}
                    </span>
                  </div>
                  <button
                    onClick={handleSaveCategory}
                    disabled={!newCategory.name.trim()}
                    className="flex-1 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-30 text-white font-semibold rounded-xl transition-all"
                  >
                    {isEditing ? 'Save Changes' : 'Create Category'}
                  </button>
                  {isEditing && (
                    <button
                      onClick={() => setNewCategory(BLANK_CATEGORY)}
                      className={`px-4 py-2 font-semibold rounded-xl ${settings.darkMode ? 'bg-white/10 hover:bg-white/20 text-white' : 'bg-gray-200 hover:bg-gray-300 text-gray-700'}`}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Existing Custom Categories */}
            {customCategories.length > 0 && (
              <div>
                <h3 className={`font-semibold mb-3 ${settings.darkMode ? 'text-white' : 'text-gray-900'}`}>
                  Your Custom Categories
                </h3>
                <div className="space-y-2">
                  {customCategories.map(cat => (
                    <div
                      key={cat.id}
                      className={`flex items-center gap-3 p-3 rounded-xl ${
                        settings.darkMode ? 'bg-white/5' : 'bg-gray-50'
                      }`}
                    >
                      <div 
                        className="w-10 h-10 rounded-lg flex items-center justify-center text-xl"
                        style={{ backgroundColor: `${cat.primaryHex}40` }}
                      >
                        {cat.emoji}
                      </div>
                      <div className="flex-1">
                        <div className={`font-medium ${settings.darkMode ? 'text-white' : 'text-gray-900'}`}>
                          {cat.name}
                        </div>
                        <div className={`text-xs ${settings.darkMode ? 'text-gray-500' : 'text-gray-400'}`}>
                          {PARTICLE_OPTIONS.find(p => p.type === cat.particleType)?.label || 'Stars'} particles
                        </div>
                      </div>
                      <button
                        onClick={() => setNewCategory(cat)}
                        aria-label={`Edit ${cat.name}`}
                        title="Edit"
                        className="p-2 text-blue-400 hover:text-blue-300 hover:bg-blue-500/20 rounded-lg transition-all"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                        </svg>
                      </button>
                      <button
                        onClick={() => handleDeleteCustomCategory(cat.id)}
                        aria-label={`Delete ${cat.name}`}
                        title="Delete"
                        className="p-2 text-red-400 hover:text-red-300 hover:bg-red-500/20 rounded-lg transition-all"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default SettingsModal;
