# Contextual entry

1. The doctor records a diagnosis, complaint or medicine.
2. The EMR matches its code against `contexts` of installed forms, then of a locally cached Marketplace index.
   Patient codes are never sent out.
3. It offers the form. The doctor accepts or dismisses it; nothing opens or saves by itself.
4. Fields with a recent value show it with date and source. It is not saved again unless re-entered.
5. Two forms asking for the same code show one field.
