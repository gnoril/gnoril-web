import React from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { FiAlignLeft, FiAlignCenter, FiAlignRight, FiAlignJustify } from 'react-icons/fi';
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

    return (
        <Sheet open={isOpen} onOpenChange={onOpenChange}>
            <SheetContent side="right" className="w-80 bg-background border-l border-white/10 text-foreground shadow-2xl">
                <SheetHeader>
                    <SheetTitle className="text-foreground/90">Appearance Settings</SheetTitle>
                    <SheetDescription className="sr-only">
                        Customize the reading experience, including font size, layout, and theme.
                    </SheetDescription>
                </SheetHeader>
                <ScrollArea className="h-[calc(100vh-5rem)] pr-4">
                    <div className="space-y-6 py-6">
                        {/* Display Mode */}
                        <div className="space-y-3">
                            <Label className="text-foreground/80">Display Options</Label>

                            {/* Invert Colors Toggle */}
                            <div className="flex items-center justify-between">
                                <span className="text-xs text-foreground/50">Dark Mode (Invert PDF)</span>
                                <Button
                                    variant={localSettings.invertColors !== false ? 'default' : 'outline'}
                                    size="sm"
                                    onClick={() => handleCommit('invertColors', localSettings.invertColors === undefined ? false : !localSettings.invertColors)}
                                    className={`h-6 text-xs px-2 border-white/10 ${localSettings.invertColors !== false ? 'bg-white/20 hover:bg-white/30' : 'bg-transparent text-foreground/50 hover:bg-white/10'}`}
                                >
                                    {localSettings.invertColors !== false ? 'On' : 'Off'}
                                </Button>
                            </div>
                        </div>

                        <Separator className="bg-white/10" />

                        {/* Font Size */}
                        <div className="space-y-3">
                            <div className="flex justify-between">
                                <Label className="text-foreground/80">Font Size</Label>
                                <span className="text-sm text-muted-foreground">{localSettings.fontSize}%</span>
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

                        <Separator className="bg-white/10" />

                        {/* Layout Lock */}
                        <div className="flex items-center justify-between">
                            <Label className="text-foreground/80">Lock Sidebar Width</Label>
                            <Button
                                variant={localSettings.layoutLocked ? 'default' : 'outline'}
                                size="sm"
                                onClick={() => handleCommit('layoutLocked', !localSettings.layoutLocked)}
                                className={`h-8 border-white/10 ${localSettings.layoutLocked ? 'bg-white/20 hover:bg-white/30' : 'bg-transparent text-foreground/50 hover:bg-white/10'}`}
                            >
                                {localSettings.layoutLocked ? 'Locked' : 'Unlocked'}
                            </Button>
                        </div>

                        <Separator className="bg-white/10" />

                        {/* Text Alignment */}
                        <div className="space-y-3">
                            <Label className="text-foreground/80">Text Alignment</Label>
                            <div className="flex gap-2">
                                <Button
                                    variant={localSettings.textAlign === 'left' ? 'default' : 'outline'}
                                    size="icon"
                                    onClick={() => handleCommit('textAlign', 'left')}
                                    className="h-8 w-8 border-white/10 bg-transparent hover:bg-white/10"
                                    title="Left Align"
                                >
                                    <FiAlignLeft />
                                </Button>
                                <Button
                                    variant={localSettings.textAlign === 'center' ? 'default' : 'outline'}
                                    size="icon"
                                    onClick={() => handleCommit('textAlign', 'center')}
                                    className="h-8 w-8 border-white/10 bg-transparent hover:bg-white/10"
                                    title="Center Align"
                                >
                                    <FiAlignCenter />
                                </Button>
                                <Button
                                    variant={localSettings.textAlign === 'right' ? 'default' : 'outline'}
                                    size="icon"
                                    onClick={() => handleCommit('textAlign', 'right')}
                                    className="h-8 w-8 border-white/10 bg-transparent hover:bg-white/10"
                                    title="Right Align"
                                >
                                    <FiAlignRight />
                                </Button>
                                <Button
                                    variant={localSettings.textAlign === 'justify' ? 'default' : 'outline'}
                                    size="icon"
                                    onClick={() => handleCommit('textAlign', 'justify')}
                                    className="h-8 w-8 border-white/10 bg-transparent hover:bg-white/10"
                                    title="Justify"
                                >
                                    <FiAlignJustify />
                                </Button>
                            </div>
                        </div>

                        <Separator className="bg-white/10" />

                        {/* Highlight Settings */}
                        <div className="space-y-3">
                            <Label className="text-foreground/80">Highlight Style</Label>
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs text-foreground/50">Artistic Rounding</span>
                                <Button
                                    variant={localSettings.highlightRounded ? 'default' : 'outline'}
                                    size="sm"
                                    onClick={() => handleCommit('highlightRounded', !localSettings.highlightRounded)}
                                    className={`h-6 text-xs px-2 border-white/10 ${localSettings.highlightRounded ? 'bg-white/20 hover:bg-white/30' : 'bg-transparent text-foreground/50 hover:bg-white/10'}`}
                                >
                                    {localSettings.highlightRounded ? 'On' : 'Off'}
                                </Button>
                            </div>
                        </div>

                        <Separator className="bg-white/10" />

                        {/* Font Family */}
                        <div className="space-y-3">
                            <Label className="text-foreground/80">Font Family</Label>
                            <Select
                                value={localSettings.fontFamily}
                                onValueChange={(val) => handleCommit('fontFamily', val)}
                            >
                                <SelectTrigger className="bg-transparent border-white/10 text-foreground/90">
                                    <SelectValue placeholder="Select font" />
                                </SelectTrigger>
                                <SelectContent className="bg-background border-white/10 text-foreground">
                                    <SelectItem value="Inter, sans-serif">Sans Serif</SelectItem>
                                    <SelectItem value="Merriweather, serif">Serif</SelectItem>
                                    <SelectItem value="Fira Code, monospace">Monospace</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <Separator className="bg-white/10" />

                        {/* View Mode & Spread */}
                        <div className="space-y-3">
                            <Label className="text-foreground/80">View Mode</Label>
                            <Select
                                value={localSettings.flow}
                                onValueChange={(val) => handleCommit('flow', val)}
                            >
                                <SelectTrigger className="bg-transparent border-white/10 text-foreground/90">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="bg-background border-white/10 text-foreground">
                                    <SelectItem value="paginated">Paged</SelectItem>
                                    <SelectItem value="scrolled">Scrolled</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {localSettings.flow === 'paginated' && (
                            <div className="space-y-3">
                                <Label className="text-foreground/80">Spread</Label>
                                <Select
                                    value={localSettings.spread}
                                    onValueChange={(val) => handleCommit('spread', val)}
                                >
                                    <SelectTrigger className="bg-transparent border-white/10 text-foreground/90">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent className="bg-background border-white/10 text-foreground">
                                        <SelectItem value="auto">Auto</SelectItem>
                                        <SelectItem value="none">Single Column</SelectItem>
                                        <SelectItem value="always">Double Column</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        <Separator className="bg-white/10" />

                        {/* Advanced Spacing */}
                        <div className="space-y-4">
                            <div className="space-y-3">
                                <div className="flex justify-between">
                                    <Label className="text-foreground/80">Side Margins</Label>
                                    <span className="text-sm text-muted-foreground">{localSettings.margin}px</span>
                                </div>
                                <Slider
                                    min={0}
                                    max={100}
                                    step={5}
                                    value={[localSettings.margin]}
                                    onValueChange={(vals) => handleLocalChange('margin', vals[0])}
                                    onValueCommit={(vals) => handleCommit('margin', vals[0])}
                                />
                            </div>

                            <div className="space-y-3">
                                <div className="flex justify-between">
                                    <Label className="text-foreground/80">Line Height</Label>
                                    <span className="text-sm text-muted-foreground">{localSettings.lineHeight}</span>
                                </div>
                                <Slider
                                    min={1}
                                    max={2.5}
                                    step={0.1}
                                    value={[localSettings.lineHeight]}
                                    onValueChange={(vals) => handleLocalChange('lineHeight', vals[0])}
                                    onValueCommit={(vals) => handleCommit('lineHeight', vals[0])}
                                />
                            </div>

                            <div className="space-y-3">
                                <div className="flex justify-between">
                                    <Label className="text-foreground/80">Word Spacing</Label>
                                    <span className="text-sm text-muted-foreground">{localSettings.wordSpacing}px</span>
                                </div>
                                <Slider
                                    min={0}
                                    max={10}
                                    step={1}
                                    value={[localSettings.wordSpacing]}
                                    onValueChange={(vals) => handleLocalChange('wordSpacing', vals[0])}
                                    onValueCommit={(vals) => handleCommit('wordSpacing', vals[0])}
                                />
                            </div>
                        </div>
                    </div>
                </ScrollArea>
            </SheetContent>
        </Sheet>
    );
};
