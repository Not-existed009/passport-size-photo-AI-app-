/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useCallback, useRef, useMemo } from 'react';
import { useDropzone } from 'react-dropzone';
import Cropper, { Area } from 'react-easy-crop';
import { GoogleGenAI } from "@google/genai";
import { 
  Upload, 
  Printer, 
  Trash2, 
  LayoutGrid, 
  Settings2, 
  Sun, 
  Contrast, 
  Maximize, 
  RotateCcw,
  Crop as CropIcon,
  Image as ImageIcon,
  Check,
  Plus,
  Layers,
  Download,
  Sparkles,
  Loader2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface PhotoState {
  id: string;
  name: string;
  url: string;
  croppedUrl: string | null;
  brightness: number;
  contrast: number;
  saturation: number;
  rotation: number;
  zoom: number;
  crop: { x: number; y: number };
  croppedAreaPixels: Area | null;
  quantity: number;
  isProcessing?: boolean;
  isTransparent?: boolean;
  aspectRatio?: number;
  presetName?: string;
}

const PASSPORT_PRESETS = [
  { name: 'Standard (35x45mm)', ratio: 35 / 45, description: 'UK, EU, India, Australia' },
  { name: 'US Passport (2x2")', ratio: 1, description: 'United States' },
  { name: 'China (33x48mm)', ratio: 33 / 48, description: 'China' },
  { name: 'Japan (35x45mm)', ratio: 35 / 45, description: 'Japan' },
  { name: 'Custom (4:3)', ratio: 4 / 3, description: 'General' },
];

export default function App() {
  const [photos, setPhotos] = useState<PhotoState[]>([]);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [paperSize, setPaperSize] = useState<'A4' | 'ROW'>('A4');
  const [isCropping, setIsCropping] = useState(false);
  const [activeTab, setActiveTab] = useState<'editor' | 'library'>('editor');
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [activePreset, setActivePreset] = useState(PASSPORT_PRESETS[0]);

  React.useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const installApp = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  const selectedPhoto = useMemo(() => 
    photos.find(p => p.id === selectedPhotoId) || null
  , [photos, selectedPhotoId]);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const newPhotos = acceptedFiles.map(file => {
      const url = URL.createObjectURL(file);
      return {
        id: Math.random().toString(36).substr(2, 9),
        name: file.name,
        url,
        croppedUrl: url,
        brightness: 100,
        contrast: 100,
        saturation: 100,
        rotation: 0,
        zoom: 1,
        crop: { x: 0, y: 0 },
        croppedAreaPixels: null,
        quantity: 4,
        aspectRatio: PASSPORT_PRESETS[0].ratio,
        presetName: PASSPORT_PRESETS[0].name,
      };
    });
    
    setPhotos(prev => [...prev, ...newPhotos]);
    if (!selectedPhotoId && newPhotos.length > 0) {
      setSelectedPhotoId(newPhotos[0].id);
    }
  }, [selectedPhotoId]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'image/*': [] },
    multiple: true,
  } as any);

  const updatePhoto = (id: string, updates: Partial<PhotoState>) => {
    setPhotos(prev => prev.map(p => p.id === id ? { ...p, ...updates } : p));
  };

  const removePhoto = (id: string) => {
    setPhotos(prev => prev.filter(p => p.id !== id));
    if (selectedPhotoId === id) {
      setSelectedPhotoId(photos.find(p => p.id !== id)?.id || null);
    }
  };

  const onCropComplete = useCallback((_croppedArea: Area, croppedAreaPixels: Area) => {
    if (selectedPhotoId) {
      updatePhoto(selectedPhotoId, { croppedAreaPixels });
    }
  }, [selectedPhotoId]);

  const generateCroppedImage = async () => {
    if (!selectedPhoto || !selectedPhoto.croppedAreaPixels) return;

    const canvas = document.createElement('canvas');
    const img = new Image();
    img.src = selectedPhoto.url;

    await new Promise((resolve) => {
      img.onload = resolve;
    });

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height, x, y } = selectedPhoto.croppedAreaPixels;
    canvas.width = width;
    canvas.height = height;

    ctx.drawImage(
      img,
      x, y, width, height,
      0, 0, width, height
    );

    const dataUrl = canvas.toDataURL('image/jpeg');
    updatePhoto(selectedPhoto.id, { croppedUrl: dataUrl });
    setIsCropping(false);
  };

  const handlePrint = () => {
    window.print();
  };

  const downloadShortcut = () => {
    const url = window.location.href;
    const content = `[InternetShortcut]\nURL=${url}`;
    const blob = new Blob([content], { type: 'text/plain' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'PassportPro.url';
    link.click();
  };

  const removeBackground = async (photo: PhotoState) => {
    if (photo.isProcessing) return;
    
    updatePhoto(photo.id, { isProcessing: true });
    
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      
      // Convert image to base64
      const response = await fetch(photo.croppedUrl || photo.url);
      const blob = await response.blob();
      const base64Data = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
        reader.readAsDataURL(blob);
      });

      const result = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            {
              inlineData: {
                data: base64Data,
                mimeType: blob.type,
              },
            },
            {
              text: 'Remove the background of this person and make it transparent. Return only the subject on a transparent background as a PNG.',
            },
          ],
        },
      });

      let newImageUrl = null;
      for (const part of result.candidates[0].content.parts) {
        if (part.inlineData) {
          newImageUrl = `data:image/png;base64,${part.inlineData.data}`;
          break;
        }
      }

      if (newImageUrl) {
        updatePhoto(photo.id, { 
          croppedUrl: newImageUrl,
          isProcessing: false,
          isTransparent: true
        });
      } else {
        throw new Error('No image returned from AI');
      }
    } catch (error) {
      console.error('Background removal failed:', error);
      alert('Background removal failed. Please try again.');
      updatePhoto(photo.id, { isProcessing: false });
    }
  };

  const aiMagicEnhance = async (photo: PhotoState) => {
    if (photo.isProcessing) return;
    updatePhoto(photo.id, { isProcessing: true });
    
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await fetch(photo.croppedUrl || photo.url);
      const blob = await response.blob();
      const base64Data = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
        reader.readAsDataURL(blob);
      });

      const result = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            { inlineData: { data: base64Data, mimeType: blob.type } },
            { text: 'Analyze this passport photo. Suggest optimal brightness, contrast, and saturation levels (0-200, where 100 is neutral). Return ONLY a JSON object like {"brightness": 110, "contrast": 105, "saturation": 100}. Do not include any other text or markdown formatting.' },
          ],
        },
      });

      const text = result.text || '';
      const jsonMatch = text.match(/\{.*\}/s);
      const jsonStr = jsonMatch ? jsonMatch[0] : text;
      const settings = JSON.parse(jsonStr);
      
      updatePhoto(photo.id, {
        ...settings,
        isProcessing: false
      });
    } catch (error) {
      console.error('AI Enhance failed:', error);
      updatePhoto(photo.id, { isProcessing: false });
    }
  };

  const totalPhotosCount = useMemo(() => 
    photos.reduce((sum, p) => sum + p.quantity, 0)
  , [photos]);

  return (
    <div className="min-h-screen bg-[#0C0C0C] text-zinc-100 font-sans selection:bg-emerald-500/30">
      {/* Header */}
      <header className="h-16 border-b border-white/5 flex items-center justify-between px-6 bg-[#121212]/80 backdrop-blur-md sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center shadow-lg shadow-emerald-500/20">
            <ImageIcon className="w-5 h-5 text-black" />
          </div>
          <h1 className="text-lg font-semibold tracking-tight">Passport Pro Business</h1>
          <span className="px-2 py-0.5 rounded bg-white/5 text-[10px] font-bold text-zinc-500 uppercase tracking-widest border border-white/5">Multi-Photo</span>
        </div>
        
        <div className="flex items-center gap-4">
          {deferredPrompt ? (
            <button 
              onClick={installApp}
              className="hidden lg:flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 text-emerald-500 font-bold rounded-full transition-all border border-emerald-500/20"
            >
              <Download className="w-4 h-4" />
              Install App
            </button>
          ) : (
            <button 
              onClick={downloadShortcut}
              className="hidden lg:flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 text-zinc-400 font-bold rounded-full transition-all border border-white/5"
              title="Download Windows Desktop Shortcut"
            >
              <Download className="w-4 h-4" />
              Desktop Shortcut
            </button>
          )}
          <div className="flex bg-white/5 p-1 rounded-xl border border-white/5 mr-4">
            <button 
              onClick={() => setActiveTab('editor')}
              className={cn(
                "px-4 py-1.5 rounded-lg text-xs font-bold uppercase tracking-widest transition-all",
                activeTab === 'editor' ? "bg-emerald-500 text-black" : "text-zinc-500 hover:text-zinc-300"
              )}
            >
              Editor
            </button>
            <button 
              onClick={() => setActiveTab('library')}
              className={cn(
                "px-4 py-1.5 rounded-lg text-xs font-bold uppercase tracking-widest transition-all",
                activeTab === 'library' ? "bg-emerald-500 text-black" : "text-zinc-500 hover:text-zinc-300"
              )}
            >
              Library
            </button>
          </div>
          <div className="hidden md:flex flex-col items-end mr-4">
            <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Total Photos</span>
            <span className="text-sm font-mono text-emerald-500">{totalPhotosCount}</span>
          </div>
          <button 
            onClick={handlePrint}
            disabled={photos.length === 0}
            className="flex items-center gap-2 px-5 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-30 disabled:hover:bg-emerald-500 text-black font-bold rounded-full transition-all active:scale-95 shadow-lg shadow-emerald-500/10"
          >
            <Printer className="w-4 h-4" />
            Print All
          </button>
        </div>
      </header>

      <main className="p-6 max-w-7xl mx-auto">
        {activeTab === 'library' ? (
          <div className="space-y-8">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Image Library</h2>
                <p className="text-zinc-500">Manage your uploaded photos and batch settings.</p>
              </div>
              <div {...getRootProps()} className="cursor-pointer">
                <input {...getInputProps()} />
                <button className="flex items-center gap-2 px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-full transition-all shadow-lg shadow-emerald-500/10">
                  <Plus className="w-4 h-4" />
                  Upload More
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {photos.map(p => (
                <div key={p.id} className="bg-[#121212] rounded-3xl border border-white/5 overflow-hidden group hover:border-emerald-500/30 transition-all shadow-xl">
                  <div className="aspect-[35/45] relative bg-white">
                    <img src={p.croppedUrl || p.url} className="w-full h-full object-cover" alt={p.name} />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                      <button 
                        onClick={() => {
                          setSelectedPhotoId(p.id);
                          setActiveTab('editor');
                        }}
                        className="p-3 bg-emerald-500 text-black rounded-full hover:scale-110 transition-transform"
                      >
                        <Settings2 className="w-5 h-5" />
                      </button>
                      <button 
                        onClick={() => removePhoto(p.id)}
                        className="p-3 bg-red-500 text-white rounded-full hover:scale-110 transition-transform"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold truncate flex-1">{p.name}</p>
                      <span className="text-[10px] font-black bg-emerald-500/10 text-emerald-500 px-2 py-0.5 rounded-full">x{p.quantity}</span>
                    </div>
                    <p className="text-[10px] text-zinc-600 uppercase tracking-widest font-bold">ID: {p.id}</p>
                  </div>
                </div>
              ))}
              {photos.length === 0 && (
                <div 
                  {...getRootProps()} 
                  className="col-span-full aspect-video rounded-3xl border-2 border-dashed border-white/5 flex flex-col items-center justify-center gap-4 hover:bg-white/5 hover:border-emerald-500/50 transition-all cursor-pointer"
                >
                  <input {...getInputProps()} />
                  <Upload className="w-12 h-12 text-zinc-600" />
                  <p className="text-zinc-500 font-medium">No photos in library. Click or drag to upload.</p>
                </div>
              )}
            </div>

            {/* Windows App Section */}
            <div className="bg-emerald-500/5 rounded-3xl p-8 border border-emerald-500/10 mt-12">
              <div className="flex items-start gap-6">
                <div className="p-4 bg-emerald-500/10 rounded-2xl">
                  <Download className="w-8 h-8 text-emerald-500" />
                </div>
                <div className="space-y-4 flex-1">
                  <div>
                    <h3 className="text-xl font-bold">Get the Windows Desktop App (.exe)</h3>
                    <p className="text-zinc-400 text-sm mt-1">Transform Passport Pro into a standalone Windows application.</p>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                    <div className="space-y-3">
                      <h4 className="text-xs font-black uppercase tracking-widest text-emerald-500">Option 1: Instant Install (PWA)</h4>
                      <p className="text-xs text-zinc-500 leading-relaxed">The fastest way. Click the "Install App" button in the header. It creates a desktop icon and runs in its own window. No download required.</p>
                      <button 
                        onClick={installApp}
                        disabled={!deferredPrompt}
                        className="px-4 py-2 bg-emerald-500 text-black text-[10px] font-black uppercase tracking-widest rounded-lg hover:bg-emerald-400 transition-all disabled:opacity-30"
                      >
                        {deferredPrompt ? 'Install Now' : 'Already Installed or Not Supported'}
                      </button>
                    </div>
                    
                    <div className="space-y-3">
                      <h4 className="text-xs font-black uppercase tracking-widest text-zinc-500">Option 2: Build Native .EXE</h4>
                      <p className="text-xs text-zinc-500 leading-relaxed">I have fixed the path issues. To generate a standalone .exe file, download the source code and run:</p>
                      <code className="block p-3 bg-black rounded-xl text-[10px] font-mono text-emerald-500 border border-white/5">
                        npm run electron:build
                      </code>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left Column: Editor & Reel */}
            <div className="lg:col-span-8 space-y-6">
              {/* Photo Reel */}
          <div className="bg-[#121212] rounded-3xl p-4 border border-white/5 overflow-x-auto scrollbar-hide flex gap-4 min-h-[120px] items-center">
            <div 
              {...getRootProps()} 
              className="flex-shrink-0 w-24 h-24 rounded-2xl border-2 border-dashed border-white/5 hover:border-emerald-500/50 hover:bg-white/5 flex flex-col items-center justify-center gap-1 cursor-pointer transition-all group"
            >
              <input {...getInputProps()} />
              <Plus className="w-6 h-6 text-zinc-500 group-hover:text-emerald-500" />
              <span className="text-[10px] font-bold text-zinc-500 uppercase">Add</span>
            </div>

            {photos.map(p => (
              <div 
                key={p.id}
                onClick={() => setSelectedPhotoId(p.id)}
                className={cn(
                  "flex-shrink-0 w-24 h-24 rounded-2xl border-2 overflow-hidden cursor-pointer transition-all relative group",
                  selectedPhotoId === p.id ? "border-emerald-500 scale-105 shadow-lg shadow-emerald-500/20" : "border-white/5 hover:border-white/20"
                )}
              >
                <img src={p.croppedUrl || p.url} className="w-full h-full object-cover" alt="" />
                <div className="absolute bottom-1 right-1 bg-black/80 backdrop-blur-md px-1.5 py-0.5 rounded-md text-[10px] font-black text-emerald-500">
                  x{p.quantity}
                </div>
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    removePhoto(p.id);
                  }}
                  className="absolute top-1 right-1 p-1 bg-red-500 rounded-md opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 className="w-3 h-3 text-white" />
                </button>
              </div>
            ))}
          </div>

          {!selectedPhoto ? (
            <div 
              {...getRootProps()} 
              className={cn(
                "aspect-video rounded-3xl border-2 border-dashed border-white/5 flex flex-col items-center justify-center gap-6 transition-all cursor-pointer hover:bg-white/[0.02] hover:border-emerald-500/50 group",
                isDragActive && "border-emerald-500 bg-emerald-500/5"
              )}
            >
              <input {...getInputProps()} />
              <div className="w-20 h-20 rounded-full bg-white/5 flex items-center justify-center group-hover:scale-110 transition-transform">
                <Upload className="w-10 h-10 text-zinc-400 group-hover:text-emerald-500 transition-colors" />
              </div>
              <div className="text-center space-y-1">
                <p className="text-xl font-semibold">Start your business batch</p>
                <p className="text-sm text-zinc-500">Upload multiple photos to arrange on one sheet</p>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Main Editor Area */}
              <div className="relative aspect-[4/3] bg-[#121212] rounded-3xl overflow-hidden border border-white/5 shadow-2xl">
                {isCropping ? (
                  <div className="absolute inset-0 z-10">
                    <Cropper
                      image={selectedPhoto.url}
                      crop={selectedPhoto.crop}
                      zoom={selectedPhoto.zoom}
                      aspect={selectedPhoto.aspectRatio || 35 / 45}
                      onCropChange={(crop) => updatePhoto(selectedPhoto.id, { crop })}
                      onZoomChange={(zoom) => updatePhoto(selectedPhoto.id, { zoom })}
                      onCropComplete={onCropComplete}
                    />
                    <div className="absolute top-6 left-6 right-6 flex justify-between items-start z-20">
                      <div className="flex flex-col gap-2">
                        {PASSPORT_PRESETS.map(preset => (
                          <button
                            key={preset.name}
                            onClick={() => updatePhoto(selectedPhoto.id, { 
                              aspectRatio: preset.ratio,
                              presetName: preset.name 
                            })}
                            className={cn(
                              "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all backdrop-blur-md border",
                              selectedPhoto.presetName === preset.name 
                                ? "bg-emerald-500 border-emerald-500 text-black" 
                                : "bg-black/40 border-white/10 text-white hover:bg-black/60"
                            )}
                          >
                            {preset.name}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-3">
                        <button 
                          onClick={() => setIsCropping(false)}
                          className="px-6 py-2 bg-zinc-800/80 hover:bg-zinc-700 backdrop-blur-md rounded-full font-medium transition-colors text-white"
                        >
                          Cancel
                        </button>
                        <button 
                          onClick={generateCroppedImage}
                          className="px-6 py-2 bg-emerald-500 hover:bg-emerald-400 text-black rounded-full font-bold transition-all flex items-center gap-2 shadow-lg shadow-emerald-500/20"
                        >
                          <Check className="w-4 h-4" />
                          Apply Crop
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-8">
                      <div 
                        className={cn(
                          "relative transition-all duration-300 ease-out shadow-[0_0_50px_rgba(0,0,0,0.5)]",
                          selectedPhoto.isProcessing && "opacity-50 grayscale blur-sm"
                        )}
                        style={{
                          transform: `rotate(${selectedPhoto.rotation}deg)`,
                          filter: `brightness(${selectedPhoto.brightness}%) contrast(${selectedPhoto.contrast}%) saturate(${selectedPhoto.saturation}%)`,
                        }}
                      >
                        <img 
                          src={selectedPhoto.croppedUrl || selectedPhoto.url} 
                          alt="Preview" 
                          className="max-h-[50vh] w-auto object-contain rounded-sm"
                        />
                        {selectedPhoto.isProcessing && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/20 backdrop-blur-sm rounded-sm">
                            <Loader2 className="w-10 h-10 text-emerald-500 animate-spin" />
                            <span className="text-xs font-black uppercase tracking-[0.3em] text-emerald-500">AI Processing...</span>
                          </div>
                        )}
                      </div>
                    
                    <div className="absolute top-6 right-6 flex gap-2">
                      <button 
                        onClick={() => setIsCropping(true)}
                        className="p-3 bg-black/40 hover:bg-emerald-500 hover:text-black backdrop-blur-md rounded-full text-white transition-all"
                        title="Crop Image"
                      >
                        <CropIcon className="w-5 h-5" />
                      </button>
                      <button 
                        onClick={() => removePhoto(selectedPhoto.id)}
                        className="p-3 bg-black/40 hover:bg-red-500 backdrop-blur-md rounded-full text-white transition-all"
                        title="Remove Image"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Layout Preview */}
              <div className="bg-[#121212] rounded-3xl p-8 border border-white/5 space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-white/5 rounded-lg">
                      <LayoutGrid className="w-4 h-4 text-emerald-500" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold uppercase tracking-widest text-zinc-400">Sheet Preview</h3>
                      <p className="text-xs text-zinc-600">A4 Paper Arrangement</p>
                    </div>
                  </div>
                  
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2 bg-white/5 p-1.5 rounded-xl border border-white/5">
                      <label className="text-[10px] text-zinc-500 uppercase tracking-widest font-black pl-3">Layout</label>
                      <select 
                        value={paperSize} 
                        onChange={(e) => setPaperSize(e.target.value as 'A4' | 'ROW')}
                        className="bg-zinc-800 border-none rounded-lg px-3 py-1.5 text-sm outline-none focus:ring-2 ring-emerald-500/20 transition-all font-bold"
                      >
                        <option value="A4">A4 Sheet</option>
                        <option value="ROW">Single Row</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="flex justify-center overflow-x-auto py-4 scrollbar-hide">
                  <div 
                    className={cn(
                      "bg-white p-8 rounded-xl shadow-2xl",
                      paperSize === 'A4' ? "grid grid-cols-5 gap-2" : "flex gap-4"
                    )}
                    style={{ width: 'fit-content' }}
                  >
                    {photos.map(p => 
                      Array.from({ length: p.quantity }).map((_, i) => (
                        <div 
                          key={`${p.id}-${i}`} 
                          className="w-[35mm] h-[45mm] bg-zinc-50 border border-zinc-200 overflow-hidden relative shadow-sm"
                        >
                          <div 
                            className="w-full h-full flex items-center justify-center"
                            style={{
                              transform: `rotate(${p.rotation}deg)`,
                              filter: `brightness(${p.brightness}%) contrast(${p.contrast}%) saturate(${p.saturation}%)`
                            }}
                          >
                            <img 
                              src={p.croppedUrl || p.url} 
                              className="w-full h-full object-cover" 
                              alt="" 
                            />
                          </div>
                          <div className="absolute inset-0 border-dashed border-zinc-200 pointer-events-none opacity-50" />
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Controls */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-[#121212] rounded-3xl p-8 border border-white/5 sticky top-24 shadow-xl">
            {selectedPhoto ? (
              <div className="space-y-8">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-emerald-500/10 rounded-lg">
                      <Settings2 className="w-4 h-4 text-emerald-500" />
                    </div>
                    <span className="text-sm font-bold uppercase tracking-widest text-zinc-400">Photo Settings</span>
                  </div>
                </div>

                {/* Quantity Control */}
                <div className="space-y-4 p-4 bg-white/5 rounded-2xl border border-white/5">
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-400">
                      <Layers className="w-3.5 h-3.5" />
                      Quantity
                    </div>
                    <div className="flex items-center gap-3">
                      <button 
                        onClick={() => updatePhoto(selectedPhoto.id, { quantity: Math.max(1, selectedPhoto.quantity - 1) })}
                        className="w-8 h-8 rounded-lg bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center font-bold"
                      >
                        -
                      </button>
                      <span className="text-sm font-mono text-emerald-500 w-8 text-center">{selectedPhoto.quantity}</span>
                      <button 
                        onClick={() => updatePhoto(selectedPhoto.id, { quantity: selectedPhoto.quantity + 1 })}
                        className="w-8 h-8 rounded-lg bg-zinc-800 hover:bg-zinc-700 flex items-center justify-center font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                {/* Background Removal */}
                <div className="space-y-4 p-4 bg-emerald-500/5 rounded-2xl border border-emerald-500/10">
                  <div className="flex items-center gap-2 mb-4">
                    <Sparkles className="w-4 h-4 text-emerald-500" />
                    <span className="text-xs font-black uppercase tracking-widest text-emerald-500">AI Magic Studio</span>
                  </div>
                  
                  <div className="grid grid-cols-1 gap-3">
                    <button 
                      onClick={() => removeBackground(selectedPhoto)}
                      disabled={selectedPhoto.isProcessing}
                      className="flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-white/10 text-zinc-300 text-[10px] font-black uppercase tracking-widest rounded-xl border border-white/5 transition-all disabled:opacity-50 group"
                    >
                      <div className="flex items-center gap-3">
                        {selectedPhoto.isProcessing ? (
                          <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                        ) : (
                          <ImageIcon className="w-4 h-4 text-emerald-500 group-hover:scale-110 transition-transform" />
                        )}
                        Remove Background
                      </div>
                      <Sparkles className="w-3 h-3 opacity-50" />
                    </button>

                    <button 
                      onClick={() => aiMagicEnhance(selectedPhoto)}
                      disabled={selectedPhoto.isProcessing}
                      className="flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-white/10 text-zinc-300 text-[10px] font-black uppercase tracking-widest rounded-xl border border-white/5 transition-all disabled:opacity-50 group"
                    >
                      <div className="flex items-center gap-3">
                        {selectedPhoto.isProcessing ? (
                          <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                        ) : (
                          <Sun className="w-4 h-4 text-emerald-500 group-hover:scale-110 transition-transform" />
                        )}
                        AI Auto-Enhance
                      </div>
                      <Sparkles className="w-3 h-3 opacity-50" />
                    </button>
                  </div>
                </div>

                {/* Brightness */}
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
                      <Sun className="w-3.5 h-3.5" />
                      Brightness
                    </div>
                    <span className="text-[10px] font-black bg-emerald-500/10 text-emerald-500 px-2 py-0.5 rounded-full">{selectedPhoto.brightness}%</span>
                  </div>
                  <input 
                    type="range" 
                    min="50" max="150" 
                    value={selectedPhoto.brightness}
                    onChange={(e) => updatePhoto(selectedPhoto.id, { brightness: Number(e.target.value) })}
                    className="w-full accent-emerald-500 h-1 bg-zinc-800 rounded-full appearance-none cursor-pointer hover:bg-zinc-700 transition-colors"
                  />
                </div>

                {/* Contrast */}
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
                      <Contrast className="w-3.5 h-3.5" />
                      Contrast
                    </div>
                    <span className="text-[10px] font-black bg-emerald-500/10 text-emerald-500 px-2 py-0.5 rounded-full">{selectedPhoto.contrast}%</span>
                  </div>
                  <input 
                    type="range" 
                    min="50" max="150" 
                    value={selectedPhoto.contrast}
                    onChange={(e) => updatePhoto(selectedPhoto.id, { contrast: Number(e.target.value) })}
                    className="w-full accent-emerald-500 h-1 bg-zinc-800 rounded-full appearance-none cursor-pointer hover:bg-zinc-700 transition-colors"
                  />
                </div>

                {/* Saturation */}
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-500">
                      <Maximize className="w-3.5 h-3.5" />
                      Saturation
                    </div>
                    <span className="text-[10px] font-black bg-emerald-500/10 text-emerald-500 px-2 py-0.5 rounded-full">{selectedPhoto.saturation}%</span>
                  </div>
                  <input 
                    type="range" 
                    min="0" max="200" 
                    value={selectedPhoto.saturation}
                    onChange={(e) => updatePhoto(selectedPhoto.id, { saturation: Number(e.target.value) })}
                    className="w-full accent-emerald-500 h-1 bg-zinc-800 rounded-full appearance-none cursor-pointer hover:bg-zinc-700 transition-colors"
                  />
                </div>

                {/* Rotation Controls */}
                <div className="pt-4 space-y-4">
                  <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">Orientation</p>
                  <div className="grid grid-cols-2 gap-3">
                    <button 
                      onClick={() => updatePhoto(selectedPhoto.id, { rotation: selectedPhoto.rotation - 90 })}
                      className="flex flex-col items-center gap-2 p-4 bg-white/5 hover:bg-white/10 rounded-2xl transition-all group"
                    >
                      <RotateCcw className="w-5 h-5 text-zinc-400 group-hover:text-emerald-500 transition-colors" />
                      <span className="text-[10px] font-bold uppercase tracking-tighter">90° Left</span>
                    </button>
                    <button 
                      onClick={() => updatePhoto(selectedPhoto.id, { rotation: selectedPhoto.rotation + 90 })}
                      className="flex flex-col items-center gap-2 p-4 bg-white/5 hover:bg-white/10 rounded-2xl transition-all group"
                    >
                      <RotateCcw className="w-5 h-5 text-zinc-400 group-hover:text-emerald-500 transition-colors scale-x-[-1]" />
                      <span className="text-[10px] font-bold uppercase tracking-tighter">90° Right</span>
                    </button>
                  </div>
                </div>

                <div className="pt-6">
                  <button 
                    onClick={() => {
                      updatePhoto(selectedPhoto.id, {
                        brightness: 100,
                        contrast: 100,
                        saturation: 100,
                        rotation: 0,
                        zoom: 1,
                      });
                    }}
                    className="w-full py-4 border border-white/5 hover:bg-white/5 rounded-2xl transition-all text-[10px] font-black uppercase tracking-[0.2em] text-zinc-500"
                  >
                    Reset This Photo
                  </button>
                </div>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-4 py-12">
                <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center">
                  <ImageIcon className="w-8 h-8 text-zinc-600" />
                </div>
                <p className="text-sm text-zinc-500">Select a photo from the reel to adjust its settings and quantity.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    )}
  </main>

      {/* Print Styles */}
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          @page {
            size: A4;
            margin: 10mm;
          }
          body * {
            visibility: hidden;
          }
          #print-area, #print-area * {
            visibility: visible;
          }
          #print-area {
            position: fixed;
            left: 0;
            top: 0;
            width: 210mm;
            height: 297mm;
            display: block !important;
            background: white;
            padding: 0;
            margin: 0;
          }
          .print-grid {
            display: grid !important;
            grid-template-columns: repeat(5, 35mm) !important;
            gap: 2mm !important;
            justify-content: center !important;
            padding-top: 10mm !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}} />
      
      {/* Hidden print container */}
      <div id="print-area" className="hidden print:block">
        <div className={cn(
          "bg-white print-grid",
          paperSize === 'A4' ? "grid grid-cols-5 gap-2" : "flex gap-0"
        )}>
          {photos.map(p => 
            Array.from({ length: p.quantity }).map((_, i) => (
              <div 
                key={`${p.id}-${i}`} 
                className="w-[35mm] h-[45mm] border border-zinc-300 overflow-hidden relative"
              >
                <div 
                  className="w-full h-full flex items-center justify-center"
                  style={{
                    transform: `rotate(${p.rotation}deg)`,
                    filter: `brightness(${p.brightness}%) contrast(${p.contrast}%) saturate(${p.saturation}%)`
                  }}
                >
                  <img 
                    src={p.croppedUrl || p.url} 
                    className="w-full h-full object-cover" 
                    alt="" 
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
