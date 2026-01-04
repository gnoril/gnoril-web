import React from 'react';
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { FiAlignLeft, FiAlignCenter, FiAlignRight, FiAlignJustify, FiX } from 'react-icons/fi';
import { Button } from "@/components/ui/button";

export interface ReaderStyle {
    fontSize: number;
    fontFamily: string;
    margin: number;
    flow: 'paginated' | 'scrolled';
    spread: 'auto' | 'none' | 'always';
    lineHeight: number;
    wordSpacing: number;
    textAlign: 'left' | 'center' | 'right' | 'justify';
    layoutLocked?: boolean;
    highlightRounded?: boolean;
    invertColors?: boolean;
}

interface ReaderSettingsProps {
    settings: ReaderStyle;
    onSettingsChange: (settings: ReaderStyle) => void;
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
}

export const ReaderSettings: React.FC<ReaderSettingsProps> = ({ settings, onSettingsChange, isOpen, onOpenChange }) => {
    // Local state for immediate UI feedback without triggering heavy operations
    const [localSettings, setLocalSettings] = React.useState<ReaderStyle>(settings);

    // Sync local state when external settings change (e.g. initial load)
    React.useEffect(() => {
        setLocalSettings(settings);
    }, [settings]);

    const handleLocalChange = (key: keyof ReaderStyle, value: any) => {
        setLocalSettings(prev => ({ ...prev, [key]: value }));
    };

    const handleCommit = (key: keyof ReaderStyle, value: any) => {
        onSettingsChange({ ...localSettings, [key]: value });
    };

    if (!isOpen) return null;

    return (
        <>
            {/* Backdrop */}
            <div className="absolute inset-0 z-[140] bg-black/5" onClick={() => onOpenChange(false)} />

            {/* Local Settings Panel (Compact) */}
            <div className={`absolute top-[60px] right-4 z-[150] w-72 max-h-[calc(100%-80px)] ${localSettings.invertColors ? 'dark' : ''}`}>
                <div className="w-full h-full overflow-y-auto bg-background text-foreground rounded-lg shadow-xl border border-border animate-in fade-in zoom-in-95 duration-200 p-4">
                    <div className="flex justify-between items-center mb-4 pb-2 border-b border-border">
                        <h3 className="font-medium text-sm">Settings</h3>
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => onOpenChange(false)}>
                            <FiX />
                        </Button>
                    </div>

                    <div className="space-y-4">


                        {/* Font Size */}
                        <div className="space-y-2">
                            <div className="flex justify-between">
                                <Label className="text-xs text-muted-foreground">Font Size</Label>
                                <span className="text-xs text-muted-foreground">{localSettings.fontSize}%</span>
                            </div>
                            <Slider
                                min={50}
                                max={200}
                                step={10}
                                value={[localSettings.fontSize]}
                                onValueChange={(vals) => handleLocalChange('fontSize', vals[0])}
                                onValueCommit={(vals) => handleCommit('fontSize', vals[0])}
                            />
                        </div>

                        <Separator />



                        {/* Text Alignment */}
                        <div className="space-y-2">
                            <Label className="text-xs text-muted-foreground">Alignment</Label>
                            <div className="flex items-center gap-1 p-1 bg-muted/30 rounded-md">
                                <Button
                                    variant={localSettings.textAlign === 'left' ? 'secondary' : 'ghost'}
                                    size="sm"
                                    onClick={() => handleCommit('textAlign', 'left')}
                                    className="h-6 flex-1 px-0 rounded-sm hover:bg-muted"
                                >
                                    <FiAlignLeft className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                    variant={localSettings.textAlign === 'center' ? 'secondary' : 'ghost'}
                                    size="sm"
                                    onClick={() => handleCommit('textAlign', 'center')}
                                    className="h-6 flex-1 px-0 rounded-sm hover:bg-muted"
                                >
                                    <FiAlignCenter className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                    variant={localSettings.textAlign === 'right' ? 'secondary' : 'ghost'}
                                    size="sm"
                                    onClick={() => handleCommit('textAlign', 'right')}
                                    className="h-6 flex-1 px-0 rounded-sm hover:bg-muted"
                                >
                                    <FiAlignRight className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                    variant={localSettings.textAlign === 'justify' ? 'secondary' : 'ghost'}
                                    size="sm"
                                    onClick={() => handleCommit('textAlign', 'justify')}
                                    className="h-6 flex-1 px-0 rounded-sm hover:bg-muted"
                                >
                                    <FiAlignJustify className="w-3.5 h-3.5" />
                                </Button>
                            </div>
                        </div>

                        <Separator />

                        {/* Font Family */}
                        <div className="space-y-2">
                            <Label className="text-xs text-muted-foreground">Font Family</Label>
                            <Select
                                value={localSettings.fontFamily}
                                onValueChange={(val) => handleCommit('fontFamily', val)}
                            >
                                <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select font" /></SelectTrigger>
                                <SelectContent className="z-[200]">
                                    <SelectItem value="Inter, sans-serif">Sans Serif</SelectItem>
                                    <SelectItem value="Merriweather, serif">Serif</SelectItem>
                                    <SelectItem value='Cascadia Code, "CaskaydiaCove Nerd Font", monospace'>Cascadia (Code)</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <Separator />

                        {/* View Mode & Spread */}
                        <div className="space-y-2">
                            <Label className="text-xs text-muted-foreground">View Mode</Label>
                            <Select value={localSettings.flow} onValueChange={(val) => handleCommit('flow', val)}>
                                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                                <SelectContent className="z-[200]">
                                    <SelectItem value="paginated">Paged</SelectItem>
                                    <SelectItem value="scrolled">Scrolled</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {localSettings.flow === 'paginated' && (
                            <div className="space-y-2">
                                <Label className="text-xs text-muted-foreground">Spread</Label>
                                <Select value={localSettings.spread} onValueChange={(val) => handleCommit('spread', val)}>
                                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                                    <SelectContent className="z-[200]">
                                        <SelectItem value="auto">Auto</SelectItem>
                                        <SelectItem value="none">Single</SelectItem>
                                        <SelectItem value="always">Double</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        <Separator />

                        {/* Margins & Line Height (Collapsed for compactness) */}
                        <div className="space-y-2">
                            <div className="flex justify-between"><Label className="text-xs text-muted-foreground">Margins</Label><span className="text-xs">{localSettings.margin}px</span></div>
                            <Slider min={0} max={100} step={5} value={[localSettings.margin]} onValueChange={(vals) => handleLocalChange('margin', vals[0])} onValueCommit={(vals) => handleCommit('margin', vals[0])} />
                        </div>
                        <div className="space-y-2">
                            <div className="flex justify-between"><Label className="text-xs text-muted-foreground">Line Height</Label><span className="text-xs">{localSettings.lineHeight}</span></div>
                            <Slider min={1} max={2.5} step={0.1} value={[localSettings.lineHeight]} onValueChange={(vals) => handleLocalChange('lineHeight', vals[0])} onValueCommit={(vals) => handleCommit('lineHeight', vals[0])} />
                        </div>

                    </div>
                </div>
            </div>
        </>
    );
};
