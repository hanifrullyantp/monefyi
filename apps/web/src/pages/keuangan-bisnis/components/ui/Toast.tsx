import React from 'react';
import { CheckCircle, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

const iconMap = {
  success: <CheckCircle size={18} className="text-green-500" />,
  error: <XCircle size={18} className="text-red-500" />,
  warning: <AlertTriangle size={18} className="text-yellow-500" />,
  info: <Info size={18} className="text-blue-500" />,
};

const bgMap = {
  success: 'border-l-4 border-green-500 bg-green-50',
  error: 'border-l-4 border-red-500 bg-red-50',
  warning: 'border-l-4 border-yellow-500 bg-yellow-50',
  info: 'border-l-4 border-blue-500 bg-blue-50',
};

const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useApp();
  return (
    <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2 min-w-[300px]">
      {toasts.map(t => (
        <div key={t.id} className={`flex items-start gap-3 p-4 rounded-xl shadow-lg ${bgMap[t.tipe]} animate-slide-in`}>
          <div className="mt-0.5">{iconMap[t.tipe]}</div>
          <p className="flex-1 text-sm text-gray-700 font-medium">{t.pesan}</p>
          <button onClick={() => removeToast(t.id)} className="mt-0.5 hover:opacity-70">
            <X size={14} className="text-gray-400" />
          </button>
        </div>
      ))}
    </div>
  );
};

export default ToastContainer;
