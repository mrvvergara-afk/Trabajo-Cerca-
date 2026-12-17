import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

from automation.audit_chatgpt_batch_history import audit
from automation.stage_chatgpt_handoff import prepare


class ChatGPTBatchHistoryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.empty = {"schema_version":1,"producer":"chatgpt_territorial",
                      "batches":[],"seen_offer_ids":[],"seen_url_hashes":[]}
        self.old_day = date(2026,11,18)
        self.today = date(2026,12,17)
        self.old = self.offer(1, self.old_day, undated=True)
        self.new = self.offer(2, self.today)

    def offer(self, n, day, undated=False):
        item = {"id_fuente":"cg_"+f"{n:020x}","cargo":"Operario industrial "+str(n),
                "empresa":"Empresa de ensayo","comunas":["Angol"],
                "ubicacion_trabajo":"Planta en Angol","modalidad":"presencial","salario":None,
                "url_original":"https://empleos.example.org/job/"+str(n),
                "enlace_postulacion":"https://empleos.example.org/job/"+str(n),
                "fecha_publicacion":None if undated else day.isoformat(),
                "fecha_descubrimiento":day.isoformat(),"fecha_cierre":"2026-11-24" if undated else "2027-01-15"}
        if undated:
            item.update(vigencia_fuente="postulacion_abierta_verificada",fecha_verificacion=day.isoformat())
        return item

    def stage(self, offer, index, day):
        payload={"schema_version":1,"producer":"chatgpt_territorial",
                 "approval":"approved_for_publication","offers":[offer]}
        path,batch,updated=prepare(payload,index,day=day.strftime("%Y%m%d"),today=day)
        target=self.root/path
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_text(json.dumps(batch,ensure_ascii=False),encoding="utf-8")
        (self.root/"index.json").write_text(json.dumps(updated),encoding="utf-8")
        return path,updated

    def test_immutable_expired_history_does_not_block_new_current_offer(self):
        old_path,base=self.stage(self.old,self.empty,self.old_day)
        original=(self.root/old_path).read_bytes()
        self.stage(self.new,base,self.today)
        report=audit(self.root,base,lambda path:original,self.today)
        self.assertEqual(report,{"historical_batches":1,"new_batches":1,"unique_offers":2})

    def test_old_batch_cannot_be_reintroduced_as_new(self):
        self.stage(self.old,self.empty,self.old_day)
        with self.assertRaisesRegex(ValueError,"new_batch_backdated"):
            audit(self.root,self.empty,lambda path:None,self.today)

    def test_historical_batch_bytes_are_immutable(self):
        old_path,base=self.stage(self.old,self.empty,self.old_day)
        original=(self.root/old_path).read_bytes()
        (self.root/old_path).write_bytes(original+b" ")
        with self.assertRaisesRegex(ValueError,"historical_batch_changed"):
            audit(self.root,base,lambda path:original,self.today)

    def test_fresh_batch_still_rejects_expired_original_offer(self):
        item=self.offer(3,self.today)
        path,index=self.stage(item,self.empty,self.today)
        batch=json.loads((self.root/path).read_bytes())
        batch["offers"][0]["fecha_cierre"]="2026-12-16"
        (self.root/path).write_text(json.dumps(batch),encoding="utf-8")
        with self.assertRaisesRegex(ValueError,"expired_offer"):
            audit(self.root,self.empty,lambda path:None,self.today)


if __name__ == "__main__":
    unittest.main()
