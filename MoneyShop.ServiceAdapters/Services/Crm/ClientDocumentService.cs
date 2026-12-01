using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Microsoft.EntityFrameworkCore;
using MoneyShop.DomainModel.Entities;
using MoneyShop.Infrastructure.EntityFramework.DBContext;
using MoneyShop.ServiceInterface.Interfaces.Crm;

namespace MoneyShop.ServiceAdapters.Services.Crm
{
    /// <summary>
    /// The broker's uploads to a client's folder. Every read goes through the broker query filter,
    /// so a broker never lists, opens or deletes another broker's document. A document added by the
    /// Super Admin (unscoped) belongs to the client's broker.
    /// </summary>
    public class ClientDocumentService : IClientDocumentService
    {
        private readonly MoneyShopDbContext _context;

        public ClientDocumentService(MoneyShopDbContext context)
        {
            _context = context;
        }

        public List<ClientDocumentInfo> List(int userId) =>
            _context.ClientDocuments.AsNoTracking()
                .Where(d => d.UserId == userId)
                .OrderByDescending(d => d.CreatedAt)
                .Select(d => new ClientDocumentInfo
                {
                    Id = d.Id,
                    UserId = d.UserId,
                    Folder = d.Folder,
                    BankName = d.Folder == ClientDocumentFolders.Banca ? d.BankName : null,
                    FolderName = d.Folder == ClientDocumentFolders.Propriu ? d.BankName : null,
                    FileName = d.FileName,
                    MimeType = d.MimeType,
                    FileSize = d.FileSize,
                    CreatedAt = d.CreatedAt,
                })
                .ToList();

        public ClientDocumentInfo Add(int userId, string folder, string? name, string fileName, string mimeType, byte[] content, int? uploadedByUserId)
        {
            var doc = new ClientDocument
            {
                BrokerProfileId = OwnerFor(userId),
                UserId = userId,
                Folder = folder,
                BankName = ClientDocumentFolders.IsNamed(folder) ? Trim(name, 100) : null,
                FileName = Trim(fileName, 255) ?? "document",
                MimeType = Trim(mimeType, 100) ?? "application/octet-stream",
                FileSize = content.LongLength,
                Content = content,
                UploadedByUserId = uploadedByUserId,
                CreatedAt = DateTime.UtcNow,
            };
            _context.ClientDocuments.Add(doc);
            _context.SaveChanges();
            return ToInfo(doc);
        }

        public ClientDocumentInfo? Rename(int documentId, string? fileName)
        {
            var doc = _context.ClientDocuments.AsNoTracking()
                .Where(d => d.Id == documentId)
                .Select(d => new ClientDocument
                {
                    Id = d.Id, BrokerProfileId = d.BrokerProfileId, UserId = d.UserId, Folder = d.Folder, BankName = d.BankName,
                    FileName = d.FileName, MimeType = d.MimeType, FileSize = d.FileSize, Content = Array.Empty<byte>(),
                    UploadedByUserId = d.UploadedByUserId, CreatedAt = d.CreatedAt,
                })
                .FirstOrDefault();
            if (doc == null) return null;
            var name = CleanName(fileName, Path.GetExtension(doc.FileName));
            if (name == null) return null;
            doc.FileName = name;
            var tracked = _context.ClientDocuments.Local.FirstOrDefault(d => d.Id == documentId);
            if (tracked != null)
            {
                tracked.FileName = name;
                _context.SaveChanges();
                return ToInfo(doc);
            }
            _context.ClientDocuments.Attach(doc);
            _context.Entry(doc).Property(d => d.FileName).IsModified = true;
            _context.SaveChanges();
            _context.Entry(doc).State = EntityState.Detached;
            return ToInfo(doc);
        }

        /// <summary>The name without path or reserved characters, with the original extension; null when nothing is left.</summary>
        internal static string? CleanName(string? fileName, string extension)
        {
            var invalid = Path.GetInvalidFileNameChars().Concat(new[] { '\\', '/', ':', '*', '?', '"', '<', '>', '|' }).ToHashSet();
            var cleaned = new string((fileName ?? string.Empty).Where(c => !invalid.Contains(c) && !char.IsControl(c)).ToArray()).Trim().Trim('.').Trim();
            if (!string.IsNullOrEmpty(extension) && cleaned.EndsWith(extension, StringComparison.OrdinalIgnoreCase))
                cleaned = cleaned.Substring(0, cleaned.Length - extension.Length).TrimEnd();
            if (cleaned.Length == 0) return null;
            var max = 255 - extension.Length;
            if (cleaned.Length > max) cleaned = cleaned.Substring(0, max).TrimEnd();
            return cleaned + extension;
        }

        private static ClientDocumentInfo ToInfo(ClientDocument doc) =>
            new ClientDocumentInfo
            {
                Id = doc.Id,
                UserId = doc.UserId,
                Folder = doc.Folder,
                BankName = doc.Folder == ClientDocumentFolders.Banca ? doc.BankName : null,
                FolderName = doc.Folder == ClientDocumentFolders.Propriu ? doc.BankName : null,
                FileName = doc.FileName,
                MimeType = doc.MimeType,
                FileSize = doc.FileSize,
                CreatedAt = doc.CreatedAt,
            };

        public ClientDocumentFile? Get(int documentId) =>
            _context.ClientDocuments.AsNoTracking()
                .Where(d => d.Id == documentId)
                .Select(d => new ClientDocumentFile { Id = d.Id, UserId = d.UserId, FileName = d.FileName, MimeType = d.MimeType, Content = d.Content })
                .FirstOrDefault();

        public bool Delete(int documentId)
        {
            var doc = _context.ClientDocuments.FirstOrDefault(d => d.Id == documentId);
            if (doc == null) return false;
            _context.ClientDocuments.Remove(doc);
            _context.SaveChanges();
            return true;
        }

        private int? OwnerFor(int userId)
        {
            if (_context.BrokerScopeId is > 0) return _context.BrokerScopeId;
            return _context.AcordClients.Where(a => a.UserId == userId && a.BrokerProfileId != null)
                       .OrderByDescending(a => a.CreatedAt).Select(a => a.BrokerProfileId).FirstOrDefault()
                   ?? _context.Applications.Where(a => a.UserId == userId && a.BrokerProfileId != null)
                       .OrderByDescending(a => a.UpdatedAt).Select(a => a.BrokerProfileId).FirstOrDefault();
        }

        private static string? Trim(string? value, int max)
        {
            var v = value?.Trim();
            if (string.IsNullOrEmpty(v)) return null;
            return v.Length > max ? v.Substring(0, max) : v;
        }
    }
}
