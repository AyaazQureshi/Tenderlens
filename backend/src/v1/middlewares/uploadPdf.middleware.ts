import multer from 'multer';
import { AppError } from '../../utils/errors';

export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB (also keeps the stored file well under Mongo's 16 MB limit)

/**
 * Tender PDFs are held in memory (never written to a public path) and persisted by the
 * service layer. The MIME type and extension are client-supplied hints only — the service
 * additionally verifies the %PDF- signature and the PDF parser must accept the file.
 */
export const uploadPdf = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 1, fields: 5 },
  fileFilter: (_req, file, cb) => {
    const looksLikePdf =
      ['application/pdf', 'application/x-pdf'].includes(file.mimetype) && /\.pdf$/i.test(file.originalname ?? '');
    if (!looksLikePdf) {
      return cb(new AppError('Only PDF files (.pdf) are accepted.', 400));
    }
    return cb(null, true);
  },
}).single('file');
