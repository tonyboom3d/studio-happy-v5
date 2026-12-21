import React, { useState, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Minus, Plus, Users, Baby, AlertTriangle, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { validateFirstOrderMinimum, FIRST_ORDER_MIN_TICKETS_MESSAGE } from '@/lib/firstOrderMinimum';
import { computeTicketWorkshopPrice, resolveTicketWorkshopPricing } from '@/lib/ticketWorkshopPricing';

export default function TicketWorkshopParticipantsSection({
  soloTickets,
  setSoloTickets,
  parentChildTickets,
  setParentChildTickets,
  maxParticipants = 10,
  servicePricing,
  selectedSlot,
  itemPlural = 'תכשיטים',
  onContinue,
}) {
  const [validationError, setValidationError] = useState(null);

  const seatsUsed = soloTickets + parentChildTickets * 2;
  const totalTickets = soloTickets + parentChildTickets;
  const spotsExceeded = seatsUsed > maxParticipants;

  const slotPricing = useMemo(
    () => resolveTicketWorkshopPricing(servicePricing, selectedSlot),
    [selectedSlot, servicePricing]
  );

  const {
    soloTotal, parentChildTotal, totalPrice,
  } = useMemo(
    () => computeTicketWorkshopPrice({ soloTickets, parentChildTickets }, slotPricing),
    [slotPricing, soloTickets, parentChildTickets]
  );

  const handleSoloDecrease = () => {
    if (soloTickets > 0) {
      setSoloTickets(soloTickets - 1);
      setValidationError(null);
    }
  };
  const handleSoloIncrease = () => {
    if (seatsUsed >= maxParticipants) return;
    setSoloTickets(soloTickets + 1);
    setValidationError(null);
  };
  const handleParentChildDecrease = () => {
    if (parentChildTickets > 0) {
      setParentChildTickets(parentChildTickets - 1);
      setValidationError(null);
    }
  };
  const handleParentChildIncrease = () => {
    if (seatsUsed + 2 > maxParticipants) return;
    setParentChildTickets(parentChildTickets + 1);
    setValidationError(null);
  };

  const adultsCount = soloTickets + parentChildTickets;
  const childrenCount = parentChildTickets;

  const handleContinue = () => {
    if (totalTickets <= 0) {
      setValidationError('יש לבחור לפחות כרטיס אחד');
      return;
    }
    if (spotsExceeded) {
      setValidationError(`נותרו ${maxParticipants} מקומות בלבד בתאריך שנבחר`);
      return;
    }
    const firstOrderError = validateFirstOrderMinimum(totalTickets, selectedSlot);
    if (firstOrderError) {
      setValidationError(FIRST_ORDER_MIN_TICKETS_MESSAGE);
      return;
    }
    setValidationError(null);
    onContinue();
  };

  return (
    <div className="flex flex-col items-center py-4">
      <p className="text-[16px] text-[#464646]/70 mb-1">כמה משתתפים יהיו בסדנה?</p>
      <p className="text-[13px] text-[#464646]/50 mb-4">גיל מינימלי להשתתפות בסדנה: 4 (חובה בליווי הורה)</p>

      <div className="w-full max-w-md grid grid-cols-2 gap-3 mb-2">
        <div className="rounded-xl border border-[#e8e8e8] bg-white p-3">
          <div className="flex items-center justify-center gap-1.5 mb-2">
            <Users className="w-5 h-5 text-[#581E83]" />
            <span className="text-[20px] font-medium text-[#581E83]">יחיד</span>
            <span className="text-[16px] text-[#464646]/50">(9+)</span>
          </div>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={handleSoloDecrease}
              disabled={soloTickets <= 0}
              className="w-8 h-8 rounded-full border-2 border-[#5E2F88] flex items-center justify-center
                         text-[#5E2F88] hover:bg-[#5E2F88] hover:text-white transition-colors
                         disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-[#5E2F88]"
            >
              <Minus className="w-3 h-3" />
            </button>
            <motion.div
              key={soloTickets}
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="text-3xl font-bold text-[#581E83] w-9 text-center"
            >
              {soloTickets}
            </motion.div>
            <button
              type="button"
              onClick={handleSoloIncrease}
              disabled={seatsUsed >= maxParticipants}
              className="w-8 h-8 rounded-full border-2 border-[#5E2F88] flex items-center justify-center
                         text-[#5E2F88] hover:bg-[#5E2F88] hover:text-white transition-colors
                         disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-[#5E2F88]"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-[#e8e8e8] bg-white p-3">
          <div className="flex items-center justify-center gap-1.5 mb-2">
            <Baby className="w-5 h-5 text-[#581E83]" />
            <span className="text-[20px] font-medium text-[#581E83]">הורה וילד</span>
            <span className="text-[16px] text-[#464646]/50">(3-8)</span>
          </div>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={handleParentChildDecrease}
              disabled={parentChildTickets <= 0}
              className="w-8 h-8 rounded-full border-2 border-[#5E2F88] flex items-center justify-center
                         text-[#5E2F88] hover:bg-[#5E2F88] hover:text-white transition-colors
                         disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-[#5E2F88]"
            >
              <Minus className="w-3 h-3" />
            </button>
            <motion.div
              key={parentChildTickets}
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="text-3xl font-bold text-[#581E83] w-9 text-center"
            >
              {parentChildTickets}
            </motion.div>
            <button
              type="button"
              onClick={handleParentChildIncrease}
              disabled={seatsUsed + 2 > maxParticipants}
              className="w-8 h-8 rounded-full border-2 border-[#5E2F88] flex items-center justify-center
                         text-[#5E2F88] hover:bg-[#5E2F88] hover:text-white transition-colors
                         disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-[#5E2F88]"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {!spotsExceeded && seatsUsed >= maxParticipants && (
        <div className="w-full max-w-md mb-3 rounded-lg border border-amber-300 bg-amber-50 p-2.5">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
            <div className="text-xs text-amber-800">
              <p className="font-medium mb-1">צריכים מקום לקבוצה גדולה יותר מ-{maxParticipants}?</p>
              <p>
                התאריך הזה כבר כמעט מלא! מוזמנים לדבר איתנו{' '}
                <a href="https://wa.link/jbfarf" target="_blank" rel="noopener noreferrer" className="underline font-medium">
                  בוואטסאפ
                </a>
                {' '}או לבחור תאריך אחר.
              </p>
            </div>
          </div>
        </div>
      )}

      {totalTickets > 0 && (
        <div className="w-full max-w-md rounded-xl border border-[#e8e8e8] bg-[#fafafa] p-3 mb-3">
          <div className="flex items-start justify-around text-center">
            <div className="flex flex-col items-center gap-1">
              <Users className="w-5 h-5 text-[#581E83]" />
              <span className="text-[20px] font-bold text-[#581E83]">{seatsUsed}</span>
              <span className="text-[16px] text-[#464646]/60">{seatsUsed === 1 ? 'משתתף' : 'משתתפים'}</span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <Sparkles className="w-5 h-5 text-[#581E83]" />
              <span className="text-[20px] font-bold text-[#581E83]">{totalTickets}</span>
              <span className="text-[16px] text-[#464646]/60">{totalTickets === 1 ? 'תכשיט' : itemPlural}</span>
            </div>
          </div>

          {totalPrice > 0 && (
            <div className="mt-3 pt-3 border-t border-[#e8e8e8] space-y-1.5 text-[14px] text-[#464646]">
              {soloTickets > 0 && (
                <div className="flex justify-between gap-3">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    {soloTickets} × כרטיס יחיד
                  </span>
                  <span className="font-medium tabular-nums">₪{soloTotal}</span>
                </div>
              )}
              {parentChildTickets > 0 && (
                <div className="flex justify-between gap-3">
                  <span className="flex items-center gap-1.5">
                    <Baby className="w-3.5 h-3.5" />
                    {parentChildTickets} × הורה + ילד
                  </span>
                  <span className="font-medium tabular-nums">₪{parentChildTotal}</span>
                </div>
              )}
            </div>
          )}

          {seatsUsed > 0 && (
            <div className="mt-3 pt-3 border-t border-[#e8e8e8] space-y-1">
              <div className="flex items-center gap-1.5 font-medium text-[#581E83] text-[14px]">
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>
                  סה״כ {seatsUsed} {seatsUsed === 1 ? 'משתתף' : 'משתתפים'} מגיעים לסדנה
                  ({adultsCount} {adultsCount === 1 ? 'מבוגר' : 'מבוגרים'}
                  {childrenCount > 0 && ` + ${childrenCount} ${childrenCount === 1 ? 'ילד' : 'ילדים'}`})
                </span>
              </div>
              <p className="text-[12px] text-[#464646]/75 leading-relaxed pr-0.5">
                מקומות הישיבה מוגבלים — לא ניתן להביא מלווים מעבר למשתתפים שנרשמו.
              </p>
            </div>
          )}

          {totalPrice > 0 && (
            <div className="mt-3 pt-3 border-t-2 border-[#5E2F88]/25">
              <div className="flex items-center justify-between">
                <span className="text-[16px] font-bold text-[#581E83]">סה״כ עלות כרטיסים:</span>
                <span className="text-[20px] font-bold text-[#5E2F88] tabular-nums">₪{totalPrice}</span>
              </div>
              <p className="text-[12px] text-[#464646]/60 text-left mt-0.5">כולל מע״מ 18%</p>
            </div>
          )}
        </div>
      )}

      {spotsExceeded && (
        <div className="w-full max-w-md mb-3 rounded-lg border border-red-300 bg-red-50 p-2.5">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
            <div className="text-xs text-red-700">
              <p className="font-medium mb-1">אין מספיק מקומות בתאריך שנבחר</p>
              <p>נותרו {maxParticipants} מקומות בלבד. הפחיתו משתתפים, בחרו תאריך אחר, או{' '}
                <a href="https://wa.link/jbfarf" target="_blank" rel="noopener noreferrer" className="underline font-medium">
                  צרו קשר בוואטסאפ
                </a> לבירור.
              </p>
            </div>
          </div>
        </div>
      )}

      {validationError === FIRST_ORDER_MIN_TICKETS_MESSAGE && (
        <motion.div
          initial={{ opacity: 0, y: -5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -5 }}
          className="w-full max-w-md mb-3 rounded-lg border border-amber-300 bg-amber-50 p-2.5"
        >
          <p className="text-xs text-amber-900 text-center leading-relaxed">
            {FIRST_ORDER_MIN_TICKETS_MESSAGE}
          </p>
        </motion.div>
      )}

      <div className="w-full max-w-md flex flex-col gap-2">
        <Button
          onClick={handleContinue}
          className="w-full bg-[#5E2F88] hover:bg-[#7B3DB0] text-white py-2.5 rounded-lg text-base"
        >
          המשך לסיכום הזמנה
        </Button>

        <AnimatePresence>
          {validationError && validationError !== FIRST_ORDER_MIN_TICKETS_MESSAGE && (
            <motion.p
              initial={{ opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              className="text-xs text-red-600 text-center max-w-[300px]"
            >
              {validationError}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
