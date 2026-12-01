using System;
using System.Collections.Generic;

namespace MoneyShop.ServiceInterface.Interfaces.Crm
{
    /// <summary>
    /// Documents the broker files in a client's folder. Read and written in the broker's own scope;
    /// the list never carries file content, only the download does.
    /// </summary>
    public interface IClientDocumentService
    {
        List<ClientDocumentInfo> List(int userId);
        /// <param name="name">The bank for <see cref="ClientDocumentFolders.Banca"/>, the folder's name for <see cref="ClientDocumentFolders.Propriu"/>; ignored otherwise.</param>
        ClientDocumentInfo Add(int userId, string folder, string? name, string fileName, string mimeType, byte[] content, int? uploadedByUserId);
        /// <summary>The file, when it is in the broker's scope; null otherwise.</summary>
        ClientDocumentFile? Get(int documentId);
        bool Delete(int documentId);
        /// <summary>
        /// Gives the document a new file name, keeping its extension when the new name has none or another one.
        /// Null when the document is not in the broker's scope or the name is empty.
        /// </summary>
        ClientDocumentInfo? Rename(int documentId, string? fileName);
    }

    public static class ClientDocumentFolders
    {
        public const string Acord = "ACORD";
        public const string Venituri = "VENITURI";
        public const string Bc = "BC";
        public const string Banca = "BANCA";
        public const string Altele = "ALTELE";
        /// <summary>A folder the broker names (e.g. „Fluturași de salariu”).</summary>
        public const string Propriu = "PROPRIU";

        public static readonly string[] All = { Acord, Venituri, Bc, Banca, Altele, Propriu };

        /// <summary>The folders that carry a name: the bank, or the broker's own folder name.</summary>
        public static bool IsNamed(string folder) => folder == Banca || folder == Propriu;
    }

    public class ClientDocumentInfo
    {
        public int Id { get; set; }
        public int UserId { get; set; }
        public string Folder { get; set; } = null!;
        public string? BankName { get; set; }
        /// <summary>The name of the broker's own folder (<see cref="ClientDocumentFolders.Propriu"/>).</summary>
        public string? FolderName { get; set; }
        public string FileName { get; set; } = null!;
        public string MimeType { get; set; } = null!;
        public long FileSize { get; set; }
        public DateTime CreatedAt { get; set; }
    }

    public class ClientDocumentFile
    {
        public int Id { get; set; }
        public int UserId { get; set; }
        public string FileName { get; set; } = null!;
        public string MimeType { get; set; } = null!;
        public byte[] Content { get; set; } = null!;
    }
}
