import { motion } from "framer-motion";

interface WaveDividerProps {
    fill: string;
    position?: "top" | "bottom";
    className?: string;
    variant?: "gentle" | "active";
    duration?: number;
    delay?: number;
    direction?: "left" | "right";
}

export function WaveDivider({
    fill,
    position = "bottom",
    className = "",
    variant = "gentle",
    duration = 60,
    delay = 0,
    direction = "left"
}: WaveDividerProps) {
    const isTop = position === "top";
    const xStart = direction === "left" ? "0%" : "-50%";
    const xEnd = direction === "left" ? "-50%" : "0%";

    return (
        <div className={`absolute ${isTop ? "top-0 -translate-y-[1px]" : "bottom-0 translate-y-[1px]"} left-0 right-0 z-20 w-full overflow-hidden leading-none ${className}`}>
            <motion.div
                initial={{ x: xStart }}
                animate={{ x: xEnd }}
                transition={{
                    repeat: Infinity,
                    repeatType: "loop",
                    duration: duration,
                    ease: "linear",
                    delay: delay
                }}
                className="w-[200%] flex"
            >
                <WaveSVG fill={fill} isTop={isTop} />
                <WaveSVG fill={fill} isTop={isTop} />
            </motion.div>
        </div>
    );
}

function WaveSVG({ fill, isTop }: { fill: string; isTop: boolean }) {
    return (
        <svg
            viewBox="0 0 1440 120"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            preserveAspectRatio="none"
            className={`w-1/2 h-[80px] md:h-[120px] block flex-shrink-0 ${isTop ? "rotate-180" : ""}`}
        >
            <path
                d="M0 0L48 8.875C96 17.75 192 35.5 288 44.375C384 53.25 480 53.25 576 44.375C672 35.5 768 17.75 864 17.75C960 17.75 1056 35.5 1152 44.375C1248 53.25 1344 53.25 1392 53.25H1440V120H1392C1344 120 1248 120 1152 120C1056 120 960 120 864 120C768 120 672 120 576 120C480 120 384 120 288 120C192 120 96 120 48 120H0V0Z"
                className={fill}
            />
        </svg>
    );
}
