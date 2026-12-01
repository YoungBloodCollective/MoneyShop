using System.Linq;
using MoneyShop.ServiceAdapters.Services.Crm;
using MoneyShop.ServiceInterface.Interfaces.Crm;
using static MoneyShop.Tests.Crm.CrmServiceClientUnionTests;

namespace MoneyShop.Tests.Crm;

public class ClientDocumentServiceTests
{
    [Fact]
    public void Documents_are_filed_by_folder_and_other_brokers_cannot_list_open_or_delete_them()
    {
        var (_, db) = Build();
        var docs = new ClientDocumentService(db);

        var bank = docs.Add(BothUser, ClientDocumentFolders.Banca, " ING Bank ", "fisa.pdf", "application/pdf", new byte[] { 1, 2, 3 }, 5);
        var income = docs.Add(BothUser, ClientDocumentFolders.Venituri, "ignored", "adeverinta.pdf", "application/pdf", new byte[] { 4 }, 5);

        Assert.Equal("ING Bank", bank.BankName);
        Assert.Null(income.BankName);
        Assert.Equal(3, bank.FileSize);
        Assert.Equal(2, docs.List(BothUser).Count);
        Assert.Equal(new byte[] { 1, 2, 3 }, docs.Get(bank.Id)!.Content);
        Assert.Equal(BrokerId, db.ClientDocuments.First().BrokerProfileId);

        db.BrokerScopeId = OtherBrokerId;
        Assert.Empty(docs.List(BothUser));
        Assert.Null(docs.Get(bank.Id));
        Assert.False(docs.Delete(bank.Id));

        db.BrokerScopeId = BrokerId;
        Assert.True(docs.Delete(bank.Id));
        Assert.Single(docs.List(BothUser));
    }

    [Fact]
    public void A_folder_the_broker_names_keeps_its_name_apart_from_the_bank()
    {
        var (_, db) = Build();
        var docs = new ClientDocumentService(db);

        var own = docs.Add(BothUser, ClientDocumentFolders.Propriu, "  Fluturași de salariu ", "fluturas.pdf", "application/pdf", new byte[] { 1 }, 5);
        var bank = docs.Add(BothUser, ClientDocumentFolders.Banca, "ING Bank", "fisa.pdf", "application/pdf", new byte[] { 2 }, 5);

        Assert.Equal("Fluturași de salariu", own.FolderName);
        Assert.Null(own.BankName);
        Assert.Equal("ING Bank", bank.BankName);
        Assert.Null(bank.FolderName);

        var listed = docs.List(BothUser).Single(d => d.Id == own.Id);
        Assert.Equal(ClientDocumentFolders.Propriu, listed.Folder);
        Assert.Equal("Fluturași de salariu", listed.FolderName);
        Assert.Null(listed.BankName);
    }

    [Fact]
    public void Renaming_keeps_the_extension_and_the_content_and_stays_within_the_brokers_scope()
    {
        var (_, db) = Build();
        var docs = new ClientDocumentService(db);
        var doc = docs.Add(BothUser, ClientDocumentFolders.Venituri, null, "scan0001.pdf", "application/pdf", new byte[] { 7, 8, 9 }, 5);

        Assert.Equal("Fluturaș octombrie.pdf", docs.Rename(doc.Id, "  Fluturaș octombrie ")!.FileName);
        Assert.Equal("Fluturaș noiembrie.pdf", docs.Rename(doc.Id, "Fluturaș noiembrie.PDF")!.FileName);
        Assert.Equal("dir..x.pdf", docs.Rename(doc.Id, "../dir/../x")!.FileName);
        Assert.Null(docs.Rename(doc.Id, " / "));

        db.ChangeTracker.Clear();
        Assert.Equal("Adeverință venit.pdf", docs.Rename(doc.Id, "Adeverință venit")!.FileName);
        db.ChangeTracker.Clear();
        Assert.Equal(new byte[] { 7, 8, 9 }, docs.Get(doc.Id)!.Content);
        Assert.Equal("Adeverință venit.pdf", docs.List(BothUser).Single().FileName);

        db.BrokerScopeId = OtherBrokerId;
        Assert.Null(docs.Rename(doc.Id, "altceva"));
        db.BrokerScopeId = BrokerId;
        db.ChangeTracker.Clear();
        Assert.Equal("Adeverință venit.pdf", docs.List(BothUser).Single().FileName);
    }
}
